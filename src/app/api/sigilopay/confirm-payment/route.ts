import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { validateAndSanitizePayload, isValidEmail, sanitizeString } from '@/lib/security';
import { dbRecordSale, dbGetPendingPix, dbGetLeadAffiliate, dbBindLead, dbGetAffiliates, dbGetSales, resolveAffiliateCode } from '@/lib/affiliateDb';
import { recordPaidWithdrawalFee } from '@/lib/withdrawalFeesStore';
import { getGatewayConfig } from '@/lib/gatewayConfig';
import { getVPayAccessToken } from '@/lib/vpay';

export const dynamic = 'force-dynamic';

const PROTECTED_ADMIN_EMAILS = [
  'gerente@decolashop.com',
  'admin@decolashop.com',
  'admin@newshop.com',
];

export async function POST(req: Request) {
  try {
    const rawBody = await req.json();

    // 1. SQL Injection and XSS Payload Validation
    const payloadValidation = validateAndSanitizePayload(rawBody);
    if (!payloadValidation.safe) {
      console.warn(`[SECURITY] Requisição bloqueada em /api/sigilopay/confirm-payment: ${payloadValidation.reason}`);
      return NextResponse.json(
        { success: false, error: 'Dados inválidos ou payload suspeito detectado.' },
        { status: 400 }
      );
    }

    const { email, name, cpf, phone, password, plan, bumps, transactionId } = rawBody;

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'E-mail obrigatório para ativação da conta.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.toLowerCase().trim();

    // 2. Email format validation
    if (!isValidEmail(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: 'Formato de e-mail inválido.' },
        { status: 400 }
      );
    }

    // 3. Admin Account Protection (Prevent unauthorized account takeover)
    if (plan !== 'taxa_antecipacao' && (PROTECTED_ADMIN_EMAILS.includes(cleanEmail) || cleanEmail.startsWith('admin@'))) {
      console.warn(`[SECURITY] Tentativa de alteração não autorizada de conta administrativa: ${cleanEmail}`);
      return NextResponse.json(
        { success: false, error: 'Esta conta é restrita e não pode ser redefinida por esta rota.' },
        { status: 403 }
      );
    }

    // 4. Verificação de pagamento real junto ao Gateway Configurado (SigiloPay, Mercado Pago, Asaas ou Contingência)
    if (!transactionId) {
      return NextResponse.json(
        { success: false, error: 'Identificador de transação (transactionId) é obrigatório para validação de pagamento.' },
        { status: 400 }
      );
    }

    // Identifica transação pendente se existir para identificar o gateway utilizado
    const pendingTx = transactionId ? await dbGetPendingPix(transactionId) : null;
    const gatewayConfig = await getGatewayConfig();
    const gatewayUsed = pendingTx?.gateway || gatewayConfig.activeGateway || 'cnpay';

    // 4.1 FAST-PATH VIA SUPABASE (Evita Rate Limit 429 na CNPAY):
    // Se o webhook já processou e confirmou esta transação no banco, libera imediatamente sem consultar a API externa.
    try {
      const supabasePreCheck = getSupabaseAdmin('next_auth');
      const [claimTxRes, claimCreditRes, saleRes] = await Promise.all([
        supabasePreCheck.from('verification_tokens').select('identifier, token').eq('identifier', `claim_tx_${transactionId}`).maybeSingle(),
        supabasePreCheck.from('verification_tokens').select('identifier, token').eq('identifier', `claim_credits_${transactionId}`).maybeSingle(),
        supabasePreCheck.from('verification_tokens').select('identifier, token').eq('identifier', `affiliate_sale:${transactionId}`).maybeSingle(),
      ]);

      if (claimCreditRes.data?.token && claimCreditRes.data.token.toLowerCase().trim() === cleanEmail) {
        const effPlan = plan || pendingTx?.plan || 'pack_basico';
        let creditsToAdd = 40;
        if (effPlan === 'pack_turbo') creditsToAdd = 120;
        else if (effPlan === 'pack_imperio') creditsToAdd = 350;
        return NextResponse.json({
          success: true,
          paid: true,
          plan: effPlan,
          creditsAdded: creditsToAdd,
          message: `Pagamento confirmado! +${creditsToAdd} créditos adicionados à sua conta.`
        });
      }

      if (
        (claimTxRes.data?.token && claimTxRes.data.token.toLowerCase().trim() === cleanEmail) ||
        saleRes.data?.token
      ) {
        const { data: paidUser } = await supabasePreCheck
          .from('users')
          .select('plan')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (paidUser?.plan === 'monthly' || paidUser?.plan === 'lifetime') {
          return NextResponse.json({
            success: true,
            paid: true,
            plan: paidUser.plan,
            initialCredits: paidUser.plan === 'monthly' ? 30 : 50,
            transactionId,
            message: 'Pagamento confirmado via webhook e conta liberada com sucesso!'
          });
        }
      }
    } catch {}

    let isPaid = false;
    let isRateLimited = false;
    let txStatus = '';
    let txData: any = {};

    try {
      if (gatewayUsed === 'cnpay') {
        const pubKey = gatewayConfig.gateways.cnpay.publicKey || gatewayConfig.gateways.cnpay.apiKey || process.env.CNPAY_PUBLIC_KEY || process.env.CNPAY_API_KEY || 'iamironman2001m_sx5rkd8l9vgz62g8';
        const secKey = gatewayConfig.gateways.cnpay.secretKey || process.env.CNPAY_SECRET_KEY || 'tc400nnkn9ksyzh8ftwxhe1ot5i3efg7hq3o2p01z2vkvhpmwvkdqrzf6mwds819';
        const baseUrl = gatewayConfig.gateways.cnpay.baseUrl || process.env.CNPAY_BASE_URL || 'https://painel.appcnpay.com/api/v1';

        if (pubKey && secKey) {
          let checkRes = await fetch(`${baseUrl}/gateway/transactions?id=${encodeURIComponent(transactionId)}`, {
            headers: {
              'Content-Type': 'application/json',
              'x-public-key': pubKey,
              'x-secret-key': secKey,
            }
          });

          if (checkRes.status === 429) {
            isRateLimited = true;
          } else if (!checkRes.ok && transactionId.startsWith('DECOLA-')) {
            checkRes = await fetch(`${baseUrl}/gateway/transactions?clientIdentifier=${encodeURIComponent(transactionId)}`, {
              headers: {
                'Content-Type': 'application/json',
                'x-public-key': pubKey,
                'x-secret-key': secKey,
              }
            });
            if (checkRes.status === 429) {
              isRateLimited = true;
            }
          }

          if (checkRes.ok) {
            txData = await checkRes.json();
            txStatus = String(txData.status || '').toUpperCase();
            isPaid = txStatus === 'PAID' || txStatus === 'COMPLETED' || txStatus === 'APPROVED' || txStatus === 'CONFIRMED' || Boolean(txData.payedAt);
            txData.amount = txData.amount || txData.chargeAmount;
          }
        }
      } else if (gatewayUsed === 'vpay') {
        const apiKey = gatewayConfig.gateways.vpay.apiKey || gatewayConfig.gateways.vpay.clientId || process.env.VPAY_API_KEY || 'vp_82c63bcb1e4e93243ea6643fcd7a4c90';
        const apiSecret = gatewayConfig.gateways.vpay.apiSecret || gatewayConfig.gateways.vpay.clientSecret || process.env.VPAY_API_SECRET || '15f4a8308c85551bcdd6d4ff5f0a6b5aad58bf090b06d633902980ad18e733a2';
        const baseUrl = gatewayConfig.gateways.vpay.baseUrl || process.env.VPAY_BASE_URL || 'https://vpay-api.onrender.com/api';

        if (apiKey && apiSecret) {
          try {
            const token = await getVPayAccessToken(apiKey, apiSecret, baseUrl);
            const checkRes = await fetch(`${baseUrl}/v1/pix/transacoes/${encodeURIComponent(transactionId)}`, {
              headers: {
                'Authorization': `Bearer ${token}`
              }
            });
            if (checkRes.ok) {
              txData = await checkRes.json();
              txStatus = String(txData.situacao || txData.status || '').toUpperCase();
              isPaid = txStatus === 'CONCLUIDA' || txStatus === 'LIQUIDADA' || txStatus === 'PAID' || Boolean(txData.liquidadoEm);
              txData.amount = parseFloat(txData.valorBruto || txData.valor || '0') || txData.amount;
            }
          } catch (e: any) {
            console.warn('[VPAY Confirm Error]:', e.message);
          }
        }
      } else if (gatewayUsed === 'finxpay') {
        const apiKey = gatewayConfig.gateways.finxpay?.apiKey || process.env.FINXPAY_API_KEY || 'finx_live_f370bb233514c09f25e3cceca69f571d64e9bcf5db68c1c1e4bcef5d3fa87fb8';
        const baseUrl = gatewayConfig.gateways.finxpay?.baseUrl || process.env.FINXPAY_BASE_URL || 'https://finxpay.tech';

        if (apiKey) {
          try {
            const checkRes = await fetch(`${baseUrl}/api/pix/${encodeURIComponent(transactionId)}`, {
              headers: {
                'x-api-key': apiKey,
                'Content-Type': 'application/json'
              }
            });

            if (checkRes.ok) {
              txData = await checkRes.json();
              txStatus = String(txData.status || '').toUpperCase();
              isPaid = txStatus === 'CONFIRMED' || txStatus === 'PAID' || txStatus === 'COMPLETED' || Boolean(txData.paid_at);
              txData.amount = parseFloat(txData.amount || '0') || txData.net_amount || txData.amount;
            }
          } catch (e: any) {
            console.warn('[FINXPAY Confirm Error]:', e.message);
          }
        }
      } else if (gatewayUsed === 'sigilopay') {
        const sigiloPublicKey = gatewayConfig.gateways.sigilopay.publicKey || process.env.SIGILOPAY_PUBLIC_KEY || 'kaiofredy2908_1cmq6fd3bmq2s24u';
        const sigiloSecretKey = gatewayConfig.gateways.sigilopay.secretKey || process.env.SIGILOPAY_SECRET_KEY || 'tzlk0xxe8t4dybi2t0o1udw1ckczp01a4a9hbgptalozcan5hh0r59qw41seo3ze';
        const sigiloBaseUrl = gatewayConfig.gateways.sigilopay.baseUrl || process.env.SIGILOPAY_BASE_URL || 'https://app.sigilopay.com.br';

        let checkRes = await fetch(`${sigiloBaseUrl}/api/v1/gateway/transactions?id=${encodeURIComponent(transactionId)}`, {
          headers: {
            'x-public-key': sigiloPublicKey,
            'x-secret-key': sigiloSecretKey
          }
        });

        if (!checkRes.ok) {
          checkRes = await fetch(`${sigiloBaseUrl}/api/v1/gateway/transactions?clientIdentifier=${encodeURIComponent(transactionId)}`, {
            headers: {
              'x-public-key': sigiloPublicKey,
              'x-secret-key': sigiloSecretKey
            }
          });
        }

        if (checkRes.ok) {
          txData = await checkRes.json();
          txStatus = String(txData.status || '').toUpperCase();
          isPaid = txStatus === 'PAID' || txStatus === 'COMPLETED' || txStatus === 'APPROVED' || txStatus === 'CONFIRMED' || !!txData.payedAt;
        } else {
          return NextResponse.json({
            success: false,
            paid: false,
            error: 'Transação não encontrada ou inválida no gateway SigiloPay.'
          }, { status: 400 });
        }
      }
    } catch (gatewayErr) {
      console.error(`Erro ao verificar status no gateway [${gatewayUsed}]:`, gatewayErr);
      return NextResponse.json({
        success: false,
        paid: false,
        error: 'Erro de comunicação com o gateway bancário. Tente novamente em instantes.'
      }, { status: 502 });
    }

    if (!isPaid && isRateLimited) {
      return NextResponse.json({
        success: false,
        paid: false,
        rateLimited: true,
        error: 'Aguardando confirmação automática do banco (webhook). Aguarde alguns segundos antes de consultar novamente.'
      }, { status: 429 });
    }

    if (!isPaid) {
      return NextResponse.json({
        success: false,
        paid: false,
        status: txStatus,
        error: 'Pagamento via PIX ainda não identificado no sistema bancário. Por favor, conclua o pagamento no aplicativo do seu banco e tente novamente.'
      }, { status: 400 });
    }

    // Plano e integridade da transação
    const effectivePlan = plan || pendingTx?.plan || 'lifetime';
    const isTaxaAntecipacao = effectivePlan === 'taxa_antecipacao';
    const isCreditsRecharge = effectivePlan.startsWith('pack_') || effectivePlan === 'creditos_ia' || effectivePlan === 'ai_credits';

    const paidAmount = Number(txData.amount || txData.value || txData.data?.amount || 0);

    // TRATAMENTO EXCLUSIVO DE RECARGA DE CRÉDITOS IA:
    // Trava rigorosa: só credita se comprovadamente pago na SigiloPay com valor real e sem replay attack
    if (isCreditsRecharge) {
      const minAmount = effectivePlan === 'pack_imperio' ? 35 : effectivePlan === 'pack_turbo' ? 18 : 9;

      if (paidAmount > 0 && paidAmount < minAmount) {
        console.warn(`[SECURITY ALERT] Valor pago na SigiloPay insuficiente para créditos ${effectivePlan}: R$ ${paidAmount}`);
        return NextResponse.json({
          success: false,
          paid: false,
          error: 'Valor identificado no pagamento é insuficiente para o pacote de créditos selecionado.'
        }, { status: 400 });
      }

      // Prevenção contra Replay Attack (impede creditar mais de 1 vez a mesma transação)
      const claimId = `claim_credits_${transactionId}`;
      const supabase = getSupabaseAdmin('next_auth');
      const { data: alreadyClaimed } = await supabase
        .from('verification_tokens')
        .select('identifier, token')
        .eq('identifier', claimId)
        .maybeSingle();

      if (alreadyClaimed) {
        return NextResponse.json({
          success: false,
          paid: false,
          error: 'Esta transação Pix já foi creditada anteriormente. Recarregue novamente para obter novos créditos.'
        }, { status: 409 });
      }

      // Registra claim no banco para bloquear qualquer reuso
      try {
        await supabase.from('verification_tokens').insert({
          identifier: claimId,
          token: cleanEmail,
          expires: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
        });
      } catch (err) {
        console.error('Erro ao registrar token de crédito:', err);
      }

      let creditsToAdd = 40;
      if (effectivePlan === 'pack_turbo') creditsToAdd = 120;
      else if (effectivePlan === 'pack_imperio') creditsToAdd = 350;

      console.log(`[SigiloPay Confirm] ✅ Recarga de créditos aprovada para ${cleanEmail}: +${creditsToAdd} créditos (R$ ${paidAmount || rawBody.total}).`);

      return NextResponse.json({
        success: true,
        paid: true,
        plan: effectivePlan,
        creditsAdded: creditsToAdd,
        message: `Pagamento confirmado com sucesso! +${creditsToAdd} créditos adicionados à sua conta.`
      });
    }

    // Validação de valor real pago na SigiloPay (Impede ativação com pagamentos adulterados de R$ 1,00)
    if (!isTaxaAntecipacao && effectivePlan !== 'bumps_only' && !isCreditsRecharge) {
      if (paidAmount > 0 && paidAmount < 70) {
        console.warn(`[SECURITY ALERT] Valor pago na SigiloPay (R$ ${paidAmount}) insuficiente para plano ${effectivePlan}: ${cleanEmail}`);
        return NextResponse.json({
          success: false,
          paid: false,
          error: 'O valor identificado no pagamento bancário é insuficiente para a liberação deste plano.'
        }, { status: 400 });
      }
    }

    const cleanName = sanitizeString(name || cleanEmail.split('@')[0]);

    // TRATAMENTO EXCLUSIVO DA TAXA DE SAQUE / ANTECIPAÇÃO:
    // 1. Registra no sistema de taxas de saque do Gerente
    // 2. Não altera senha/plano de usuário
    // 3. NUNCA credita comissão para afiliados
    if (isTaxaAntecipacao) {
      try {
        const feeAmount = paidAmount > 0 ? paidAmount : (Number(rawBody.total) || pendingTx?.total || 150);
        await recordPaidWithdrawalFee({
          transactionId: transactionId || undefined,
          customerEmail: cleanEmail,
          customerName: cleanName,
          amount: feeAmount,
          paidAt: Date.now()
        });
      } catch (feeErr) {
        console.error('[TAXAS SAQUE] Erro ao registrar taxa de saque paga:', feeErr);
      }

      console.log(`[SigiloPay Confirm] ✅ Taxa de saque confirmada para ${cleanEmail} (R$ ${paidAmount || rawBody.total || 150}). NENHUMA comissão repassada a afiliados.`);

      return NextResponse.json({
        success: true,
        message: 'Pagamento da taxa de antecipação confirmado com sucesso! Saque liberado.',
        email: cleanEmail,
        plan: 'taxa_antecipacao'
      });
    }
    const cleanCpf = cpf ? String(cpf).trim() : null;
    const cleanPhone = phone ? String(phone).trim() : null;
    const cleanPassword = sanitizeString(password || '');
    const isBumpsOnly = effectivePlan === 'bumps_only';
    let userPlan = plan === 'monthly' ? 'monthly' : 'lifetime';
    if (!isBumpsOnly && paidAmount > 0) {
      if (paidAmount <= 130) {
        userPlan = 'monthly';
      } else if (paidAmount >= 160) {
        userPlan = 'lifetime';
      }
    } else if (pendingTx?.plan === 'monthly') {
      userPlan = 'monthly';
    }
    const purchasedPlan = userPlan; // o que este Pix comprou (userPlan pode virar o plano mantido do cliente)
    const safeBumps = Array.isArray(bumps) 
      ? bumps.map((b: any) => sanitizeString(String(b)))
      : [];

    try {
      const supabase = getSupabaseAdmin('next_auth');

      // Prevenção contra Replay Attack (reuso do mesmo transactionId por outra conta)
      if (plan !== 'taxa_antecipacao' && plan !== 'bumps_only') {
        const claimId = `claim_tx_${transactionId}`;
        const { data: alreadyClaimed } = await supabase
          .from('verification_tokens')
          .select('identifier, token')
          .eq('identifier', claimId)
          .maybeSingle();

        if (alreadyClaimed) {
          if (alreadyClaimed.token && alreadyClaimed.token.toLowerCase().trim() === cleanEmail) {
            console.log(`[SigiloPay Confirm] Transação ${transactionId} já ativada para o mesmo cliente ${cleanEmail}. Retornando sucesso.`);
            return NextResponse.json({
              success: true,
              paid: true,
              plan: userPlan,
              message: 'Conta já ativada com sucesso!'
            });
          }
          console.warn(`[SECURITY] Tentativa de reuso da transação ${transactionId} pertencente a ${alreadyClaimed.token} por ${cleanEmail}`);
          return NextResponse.json({
            success: false,
            error: 'Esta transação já foi utilizada por outra conta.'
          }, { status: 400 });
        }

        // Registra a transação como reivindicada
        await supabase.from('verification_tokens').insert({
          identifier: claimId,
          token: cleanEmail,
          expires: new Date('2099-01-01').toISOString()
        });
      }

      // Busca dados pendentes pré-registrados para resgate de bumps, valor e afiliado
      let pendingTx: any = null;
      if (transactionId) {
        pendingTx = await dbGetPendingPix(transactionId);
      }
      if (!pendingTx && cleanEmail) {
        pendingTx = await dbGetPendingPix(cleanEmail);
      }

      const finalBumps = (safeBumps && safeBumps.length > 0) ? safeBumps : (pendingTx?.bumps || []);
      const planBase = userPlan === 'monthly' ? 89.90 : 179.90;
      const totalAmount = 
        Number(txData.amount || txData.chargeAmount) || 
        Number(rawBody.total) || 
        Number(pendingTx?.total) || 
        planBase;
      const finalTxId = transactionId || pendingTx?.transactionId;

      // Cliente já existente: preserva plano mais alto, validade, bumps, senha e dados
      const { data: existingUser } = await supabase
        .from('users')
        .select('name, image, plan, plan_expires_at')
        .eq('email', cleanEmail)
        .maybeSingle();

      let existingMeta: { avatar?: string; pwd?: string; bumps?: string[]; phone?: string; cpf?: string; createdAt?: number } = {};
      if (existingUser?.image && existingUser.image.startsWith('{')) {
        try { existingMeta = JSON.parse(existingUser.image); } catch {}
      }

      // Nunca rebaixa o plano, e comprar só bump não promove o assinante (ex.: mensal -> vitalício)
      const PLAN_RANK: Record<string, number> = { free: 0, bumps_only: 1, monthly: 2, lifetime: 3 };
      const existingPlan = existingUser?.plan || 'free';
      const hasPaidPlan = existingPlan === 'monthly' || existingPlan === 'lifetime';
      const keepExisting = hasPaidPlan && (isBumpsOnly || (PLAN_RANK[existingPlan] ?? 0) > (PLAN_RANK[userPlan] ?? 0));
      if (keepExisting) userPlan = existingPlan;

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + (userPlan === 'monthly' ? 30 : 3650)); // 10 years for lifetime
      const finalExpiresAt = keepExisting && existingUser?.plan_expires_at
        ? existingUser.plan_expires_at
        : expiresAt.toISOString();

      const userMetadata = JSON.stringify({
        ...existingMeta,
        avatar: existingMeta.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanEmail)}`,
        pwd:
          (existingMeta.pwd && existingMeta.pwd !== 'decola123' ? existingMeta.pwd : null) ||
          cleanPassword || pendingTx?.password || existingMeta.pwd || 'decola123',
        bumps: Array.from(new Set([...(existingMeta.bumps || []), ...finalBumps])),
        phone: cleanPhone || existingMeta.phone || null,
        cpf: cleanCpf || existingMeta.cpf || null,
        createdAt: existingMeta.createdAt || Date.now()
      });

      const { error: upsertErr } = await supabase
        .from('users')
        .upsert({
          email: cleanEmail,
          name: name ? cleanName : (existingUser?.name || cleanName),
          plan: userPlan,
          plan_expires_at: finalExpiresAt,
          image: userMetadata
        }, { onConflict: 'email' });

      if (upsertErr) throw upsertErr;

      console.log(`[SigiloPay Confirm] Usuário pago ${cleanEmail} registrado com sucesso no plano ${userPlan}!`);
    } catch (dbErr) {
      console.error('Erro ao registrar usuário no Supabase:', dbErr);
    }

    // 5. Registro automático de venda de afiliado no servidor (multi-dispositivo)
    if (plan !== 'taxa_antecipacao') {
      const cookiesHeader = req.headers.get('cookie') || '';
      const matchAf = cookiesHeader.match(/(?:^|;\s*)decolashop_af=([^;]+)/);
      let affiliateCode = rawBody.affiliateCode || (matchAf ? decodeURIComponent(matchAf[1]) : null);

      let pendingTx: any = null;
      if (transactionId) {
        pendingTx = await dbGetPendingPix(transactionId);
      }
      if (!pendingTx && cleanEmail) {
        pendingTx = await dbGetPendingPix(cleanEmail);
      }

      if (!affiliateCode && pendingTx?.affiliateCode) {
        affiliateCode = pendingTx.affiliateCode;
      }

      // LEAD LOCK-IN: Vínculo perpétuo de email do lead com afiliado no Supabase
      if (!affiliateCode && cleanEmail) {
        try {
          const bound = await dbGetLeadAffiliate(cleanEmail);
          if (bound) {
            affiliateCode = bound;
            console.log(`[AFILIADOS LEAD LOCK] Venda confirmada resgatada pelo vínculo perpétuo no banco: ${cleanEmail} -> ${bound}`);
          }
        } catch {}
      }

      if (affiliateCode) {
        affiliateCode = resolveAffiliateCode(affiliateCode);
      }

      if (affiliateCode && cleanEmail) {
        await dbBindLead(cleanEmail, affiliateCode).catch(() => {});
      }

      if (affiliateCode) {
        try {
          const salePlan = isBumpsOnly ? 'bumps_only' : (purchasedPlan === 'monthly' ? 'monthly' : 'lifetime');
          const planBase = isBumpsOnly ? 0 : (purchasedPlan === 'monthly' ? 89.90 : 179.90);
          const finalBumps = (safeBumps && safeBumps.length > 0) ? safeBumps : (pendingTx?.bumps || []);
          const totalAmount = 
            Number(txData.amount || txData.chargeAmount) || 
            Number(rawBody.total) || 
            Number(pendingTx?.total) || 
            planBase;
          const finalTxId = transactionId || pendingTx?.transactionId;

          await dbRecordSale({
            affiliateCode,
            plan: salePlan as any,
            planPrice: planBase,
            bumps: finalBumps,
            bumpPrices: isBumpsOnly ? totalAmount : Math.max(0, Number((totalAmount - planBase).toFixed(2))),
            totalAmount,
            customerName: cleanName,
            customerEmail: cleanEmail,
            customerPhone: cleanPhone || undefined,
            customerCpf: cleanCpf || undefined,
            transactionId: finalTxId || undefined,
          });
        } catch (affServerErr) {
          console.error('[AFILIADOS] Erro ao registrar venda de afiliado no Supabase:', affServerErr);
        }
      }
    }

    const initialCredits = userPlan === 'monthly' ? 30 : 50;

    return NextResponse.json({
      success: true,
      message: 'Pagamento confirmado e conta liberada com sucesso!',
      email: cleanEmail,
      plan: userPlan,
      initialCredits,
      transactionId: transactionId || null
    });
  } catch (err: any) {
    console.error('Erro ao processar confirm-payment:', err);
    return NextResponse.json(
      { success: false, error: 'Falha ao processar confirmação de pagamento.' },
      { status: 500 }
    );
  }
}
