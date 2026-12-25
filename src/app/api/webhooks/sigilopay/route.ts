import { NextResponse } from "next/server";
import { getSupabaseAdmin, saveVerificationToken } from "@/lib/supabaseAdmin";
import { validateAndSanitizePayload, isValidEmail } from "@/lib/security";
import { dbRecordSale, dbGetPendingPix, dbGetLeadAffiliate, dbBindLead, dbGetAffiliates, dbGetSales, resolveAffiliateCode } from "@/lib/affiliateDb";
import { recordPaidWithdrawalFee } from "@/lib/withdrawalFeesStore";
import { getGatewayConfig } from "@/lib/gatewayConfig";

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const rawBody = await req.json();

    // 1. Validate payload against SQLi & XSS attacks
    const payloadValidation = validateAndSanitizePayload(rawBody);
    if (!payloadValidation.safe) {
      console.warn(`[SECURITY] Webhook SigiloPay bloqueado por payload malicioso: ${payloadValidation.reason}`);
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    const body = rawBody;

    console.log("🔥 [WEBHOOK SIGILOPAY RECEBIDO] 🔥", JSON.stringify(body, null, 2));

    // Extração resiliente para payloads CNPAY e SigiloPay
    const txObj = body.transaction || body.data?.transaction || body.data || body;
    const client = body.client || body.customer || body.payer || txObj?.client || body.data?.client || body.data?.customer || {};
    const status = String(
      body.status ||
      body.event ||
      body.type ||
      txObj?.status ||
      body.data?.status ||
      ""
    ).toUpperCase();

    let transactionId =
      body.transactionId ||
      body.id ||
      body.transaction?.id ||
      body.data?.id ||
      body.data?.transactionId ||
      body.data?.transaction?.id ||
      body.order?.id ||
      body.clientIdentifier ||
      body.data?.clientIdentifier ||
      body.identifier ||
      body.transaction?.identifier ||
      null;

    let email = (client.email || body.email || txObj?.email || body.data?.email || "").toLowerCase().trim();

    // Registro do último webhook recebido (lido por /api/health/supabase)
    saveVerificationToken('system:last_sigilopay_webhook', JSON.stringify({
      at: new Date().toISOString(),
      status: status || null,
      event: body.event || body.type || null,
      transactionId: transactionId || null
    })).catch(() => {});

    // Ignora eventos de criação/pendência imediatamente sem gastar cota de API do gateway
    const isCreatedOnly =
      status === 'TRANSACTION_CREATED' ||
      status === 'CREATED' ||
      status === 'PENDING' ||
      status === 'WAITING_PAYMENT';
    const hasPaidTimestamp = Boolean(body.payedAt || txObj?.payedAt || body.paidAt);

    if (isCreatedOnly && !hasPaidTimestamp) {
      return NextResponse.json({ success: true, message: `Evento ${status} registrado (aguardando pagamento)` }, { status: 200 });
    }

    // Check pending transaction registry in Supabase for fallback data (by TxId and by Email)
    let pendingLocal = transactionId ? await dbGetPendingPix(transactionId) : null;
    if (!pendingLocal && email) {
      pendingLocal = await dbGetPendingPix(email);
    }

    if (pendingLocal) {
      if (!transactionId && pendingLocal.transactionId) transactionId = pendingLocal.transactionId;
      if (!email && pendingLocal.email) email = pendingLocal.email.toLowerCase().trim();
    }

    const gatewayConfig = await getGatewayConfig();
    const targetGateway = pendingLocal?.gateway || gatewayConfig.activeGateway || 'cnpay';

    // Direct gateway query for authoritative amounts/status (respeitando o gateway correto sem spam de retry 429)
    let gatewayAmount = Number(
      body.amount ||
      body.chargeAmount ||
      body.value ||
      txObj?.amount ||
      txObj?.chargeAmount ||
      body.data?.amount ||
      body.data?.chargeAmount ||
      0
    );
    let gatewayStatus: string | null = null;

    if (transactionId) {
      try {
        if (targetGateway === 'cnpay') {
          const pubKey = gatewayConfig.gateways.cnpay.publicKey || gatewayConfig.gateways.cnpay.apiKey || process.env.CNPAY_PUBLIC_KEY || 'iamironman2001m_sx5rkd8l9vgz62g8';
          const secKey = gatewayConfig.gateways.cnpay.secretKey || process.env.CNPAY_SECRET_KEY || 'tc400nnkn9ksyzh8ftwxhe1ot5i3efg7hq3o2p01z2vkvhpmwvkdqrzf6mwds819';
          const baseUrl = gatewayConfig.gateways.cnpay.baseUrl || process.env.CNPAY_BASE_URL || 'https://painel.appcnpay.com/api/v1';
          const checkRes = await fetch(`${baseUrl}/gateway/transactions?id=${encodeURIComponent(String(transactionId))}`, {
            headers: { 'Content-Type': 'application/json', 'x-public-key': pubKey, 'x-secret-key': secKey }
          });
          if (checkRes.ok) {
            const apiTx = await checkRes.json();
            const apiAmt = Number(apiTx.amount || apiTx.chargeAmount || 0);
            if (apiAmt > 0) gatewayAmount = apiAmt;
            gatewayStatus = String(apiTx.status || '').toUpperCase() || (apiTx.payedAt ? 'PAID' : null);
          }
        } else if (targetGateway === 'sigilopay') {
          const sigiloPublicKey = gatewayConfig.gateways.sigilopay.publicKey || process.env.SIGILOPAY_PUBLIC_KEY || 'kaiofredy2908_1cmq6fd3bmq2s24u';
          const sigiloSecretKey = gatewayConfig.gateways.sigilopay.secretKey || process.env.SIGILOPAY_SECRET_KEY || 'tzlk0xxe8t4dybi2t0o1udw1ckczp01a4a9hbgptalozcan5hh0r59qw41seo3ze';
          const sigiloBaseUrl = gatewayConfig.gateways.sigilopay.baseUrl || process.env.SIGILOPAY_BASE_URL || 'https://app.sigilopay.com.br';
          const checkRes = await fetch(`${sigiloBaseUrl}/api/v1/gateway/transactions?id=${encodeURIComponent(String(transactionId))}`, {
            headers: { 'x-public-key': sigiloPublicKey, 'x-secret-key': sigiloSecretKey }
          });
          if (checkRes.ok) {
            const apiTx = await checkRes.json();
            const apiAmt = Number(apiTx.amount || apiTx.chargeAmount || 0);
            if (apiAmt > 0) gatewayAmount = apiAmt;
            gatewayStatus = String(apiTx.status || '').toUpperCase() || (apiTx.payedAt ? 'PAID' : null);
          }
        }
      } catch {}
    }

    let affiliateCode =
      body.metadata?.affiliateCode ||
      body.metadata?.affiliate_code ||
      txObj?.metadata?.affiliateCode ||
      body.data?.metadata?.affiliateCode ||
      body.data?.metadata?.affiliate_code ||
      body.affiliateCode ||
      pendingLocal?.affiliateCode ||
      null;

    // Preserva o tipo exato do plano (nunca sobrescreve créditos, taxa ou bumps_only como mensal!)
    let plan = pendingLocal?.plan || body.metadata?.plan || txObj?.metadata?.plan;
    const isSpecialPlan =
      plan === 'bumps_only' ||
      plan === 'taxa_antecipacao' ||
      (typeof plan === 'string' && (plan.startsWith('pack_') || plan === 'creditos_ia' || plan === 'ai_credits'));

    if (!isSpecialPlan && gatewayAmount > 0) {
      if (gatewayAmount >= 70 && gatewayAmount <= 130) {
        plan = 'monthly';
      } else if (gatewayAmount >= 160) {
        plan = 'lifetime';
      }
    }
    if (!plan) plan = 'monthly';

    let bumps = body.metadata?.bumps || txObj?.metadata?.bumps || pendingLocal?.bumps || [];
    let total = gatewayAmount > 0
      ? gatewayAmount
      : Number(body.amount || txObj?.amount || body.total || pendingLocal?.total || (plan === 'monthly' ? 89.90 : 179.90));
    let customerName = client.name || pendingLocal?.name;
    let customerPhone = client.phone || pendingLocal?.phone;
    let customerCpf = client.document || pendingLocal?.cpf;

    if (!email || !isValidEmail(email)) {
      if (transactionId) {
        const pending = await dbGetPendingPix(transactionId);
        if (pending && pending.email) {
          console.log(`[SigiloPay Webhook] Dados recuperados via Supabase pending_pix (${transactionId}): ${pending.email}`);
          email = pending.email.toLowerCase().trim();
          if (pending.plan && !gatewayAmount) plan = pending.plan;
          if (pending.bumps) bumps = pending.bumps;
          if (pending.total && !gatewayAmount) total = Number(pending.total);
          if (pending.name) customerName = pending.name;
          if (pending.phone) customerPhone = customerPhone || pending.phone;
          if (pending.cpf) customerCpf = customerCpf || pending.cpf;
          if (!affiliateCode && pending.affiliateCode) affiliateCode = pending.affiliateCode;
        }
      }

      if (!email || !isValidEmail(email)) {
        console.warn("[SigiloPay Webhook] E-mail do cliente não encontrado no payload ou no banco Supabase:", body);
        return NextResponse.json({ success: true, message: "Aguardando e-mail do cliente" }, { status: 200 });
      }
    }

    // Fallback: check pending store by email if affiliateCode still not found
    if (!affiliateCode && email) {
      const pendingByEmail = await dbGetPendingPix(email);
      if (pendingByEmail?.affiliateCode) {
        affiliateCode = pendingByEmail.affiliateCode;
      }
    }

    if (affiliateCode) {
      affiliateCode = resolveAffiliateCode(affiliateCode);
    }

    // LEAD LOCK-IN: Fallback para vínculo perpétuo de lead no Supabase
    if (!affiliateCode && email) {
      try {
        const boundCode = await dbGetLeadAffiliate(email);
        if (boundCode) {
          affiliateCode = boundCode;
          console.log(`[AFILIADOS LEAD LOCK WEBHOOK] Venda resgatada via lead perpétuo no Supabase: ${email} -> ${boundCode}`);
        }
      } catch {}
    }

    if (affiliateCode && email) {
      dbBindLead(email, affiliateCode).catch(() => {});
    }

    // Protect administrative email
    if (email.startsWith("admin@") || email === 'gerente@decolashop.com') {
      console.warn(`[SECURITY] Tentativa de ativação de webhook para conta de admin bloqueada: ${email}`);
      return NextResponse.json({ error: "Conta protegida" }, { status: 403 });
    }

    // Aprova se o status do webhook indicar pagamento (PAID/APPROVED/PAGO/CONFIRMED) OU se confirmado na SigiloPay
    const webhookStatusApproved = 
      status.includes("PAID") || 
      status.includes("APPROVED") || 
      status.includes("PAGO") || 
      status.includes("CONFIRMED") ||
      status.includes("COMPLETED");
    const gatewayApproved = !!gatewayStatus && /PAID|APPROVED|PAGO|CONFIRMED|COMPLETED/.test(gatewayStatus);
    const isApproved = webhookStatusApproved || gatewayApproved;

    console.log(`SigiloPay Webhook: Cliente ${email} - Status webhook: ${status} / gateway: ${gatewayStatus ?? 'não confirmado'} (Aprovado: ${isApproved}) - Afiliado: ${affiliateCode || 'Nenhum'}`);

    const effectivePlan = plan || body.metadata?.plan || pendingLocal?.plan || '';
    const isTaxaAntecipacao = 
      effectivePlan === 'taxa_antecipacao' ||
      plan === 'taxa_antecipacao' || 
      body.metadata?.plan === 'taxa_antecipacao' || 
      pendingLocal?.plan === 'taxa_antecipacao';

    const isCreditsRecharge = 
      effectivePlan.startsWith('pack_') || 
      effectivePlan === 'creditos_ia' || 
      effectivePlan === 'ai_credits';

    if (isApproved) {
      if (isTaxaAntecipacao) {
        try {
          await recordPaidWithdrawalFee({
            transactionId: transactionId || undefined,
            customerEmail: email,
            customerName: customerName || email.split('@')[0],
            amount: Number(total) || 150,
            paidAt: Date.now()
          });
        } catch (feeErr) {
          console.error('[TAXAS SAQUE WEBHOOK] Erro ao registrar taxa paga:', feeErr);
        }

        console.log(`[SigiloPay Webhook] ✅ Taxa de saque aprovada para ${email} (R$ ${total}). Afiliados 100% blindados de comissão.`);
        return NextResponse.json({
          success: true,
          message: "Taxa de antecipação aprovada e registrada exclusivamente para a gerência com sucesso!",
          email,
          plan: 'taxa_antecipacao'
        }, { status: 200 });
      }

            // TRATAMENTO DE RECARGA DE CRÉDITOS IA: 0% COMISSÃO / 100% PLATAFORMA
      if (isCreditsRecharge) {
        let creditsToAdd = 40;
        if (effectivePlan === 'pack_turbo' || Number(total) >= 18) creditsToAdd = 120;
        else if (effectivePlan === 'pack_imperio' || Number(total) >= 35) creditsToAdd = 350;

        const supabase = getSupabaseAdmin('next_auth');
        const claimId = `claim_credits_${transactionId || Date.now()}`;

        try {
          const { data: alreadyClaimed } = await supabase
            .from('verification_tokens')
            .select('identifier')
            .eq('identifier', claimId)
            .maybeSingle();

          if (!alreadyClaimed) {
            await supabase.from('verification_tokens').insert({
              identifier: claimId,
              token: email,
              expires: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
            });

            const { data: userRec } = await supabase
              .from('users')
              .select('id, ai_credits')
              .eq('email', email)
              .maybeSingle();

            if (userRec) {
              const currentCredits = Number(userRec.ai_credits) || 0;
              await supabase
                .from('users')
                .update({ ai_credits: currentCredits + creditsToAdd })
                .eq('email', email);
            }
          }
        } catch (creditErr) {
          console.error('[SigiloPay Webhook] Erro ao creditar tokens:', creditErr);
        }

        console.log(`[SigiloPay Webhook] ✅ Recarga de créditos aprovada para ${email} (+${creditsToAdd} créditos). 0% comissão, 100% plataforma.`);
        return NextResponse.json({
          success: true,
          message: `Recarga de créditos aprovada (+${creditsToAdd} créditos). 0% comissão, 100% da plataforma.`,
          email,
          plan: effectivePlan,
          creditsAdded: creditsToAdd
        }, { status: 200 });
      }

      return await processApproval({
        email,
        plan,
        bumps,
        total,
        name: customerName,
        phone: customerPhone,
        cpf: customerCpf,
        transactionId,
        affiliateCode
      });
    }

    return NextResponse.json({ success: true, message: "Webhook SigiloPay processado (status não-aprovador)" }, { status: 200 });

  } catch (error: any) {
    console.error("Erro fatal no Webhook da SigiloPay:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

async function processApproval(options: {
  email: string;
  plan?: string;
  bumps?: any[];
  total?: number;
  name?: string;
  phone?: string;
  cpf?: string;
  transactionId?: string;
  affiliateCode?: string | null;
}) {
  const { email, plan = 'lifetime', bumps = [], total, name, phone, cpf, transactionId, affiliateCode } = options;

  const safeBumps = Array.isArray(bumps) ? bumps.map((b: any) => String(b.name || b.id || b)) : [];

  // 1. Atualiza/cria usuário no banco de dados se Supabase estiver ativo
  try {
    const supabase = getSupabaseAdmin('next_auth');

    // Busca usuário existente para preservar senha personalizada ou bumps
    const { data: existingUser } = await supabase
      .from('users')
      .select('name, image, plan, plan_expires_at')
      .eq('email', email)
      .maybeSingle();

    let existingMeta: any = {};
    if (existingUser?.image && existingUser.image.startsWith('{')) {
      try { existingMeta = JSON.parse(existingUser.image); } catch {}
    }

    // Busca transação pendente para resgatar senha escolhida no cadastro
    let pendingTx: any = null;
    if (transactionId) {
      pendingTx = await dbGetPendingPix(transactionId);
    }
    if (!pendingTx && email) {
      pendingTx = await dbGetPendingPix(email);
    }

    const resolvedPassword = 
      (existingMeta.pwd && existingMeta.pwd !== 'decola123' ? existingMeta.pwd : null) ||
      pendingTx?.password ||
      existingMeta.pwd ||
      'decola123';

    const mergedBumps = Array.from(new Set([
      ...(existingMeta.bumps || []),
      ...safeBumps
    ]));

    // Nunca rebaixa o plano: comprar um bump não tira o mensal/vitalício de quem já tem
    const PLAN_RANK: Record<string, number> = { free: 0, bumps_only: 1, monthly: 2, lifetime: 3 };
    const existingPlan = existingUser?.plan || 'free';
    const keepExisting = (PLAN_RANK[existingPlan] ?? 0) > (PLAN_RANK[plan] ?? 0);
    const finalPlan = keepExisting ? existingPlan : plan;

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (finalPlan === 'monthly' ? 30 : 3650));
    const finalExpiresAt = keepExisting && existingUser?.plan_expires_at
      ? existingUser.plan_expires_at
      : expiresAt.toISOString();

    const userMetadata = JSON.stringify({
      avatar: existingMeta.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(email)}`,
      pwd: resolvedPassword,
      bumps: mergedBumps,
      phone: phone || existingMeta.phone || null,
      cpf: cpf || existingMeta.cpf || null
    });

    const { error: upsertErr } = await supabase
      .from('users')
      .upsert({
        email,
        name: name || existingUser?.name || email.split('@')[0],
        plan: finalPlan,
        plan_expires_at: finalExpiresAt,
        image: userMetadata
      }, { onConflict: 'email' });

    if (upsertErr) throw upsertErr;

    if (transactionId && finalPlan !== 'taxa_antecipacao' && finalPlan !== 'bumps_only') {
      try {
        await supabase.from('verification_tokens').insert({
          identifier: `claim_tx_${transactionId}`,
          token: email,
          expires: new Date('2099-01-01').toISOString()
        });
      } catch {}
    }

    console.log(`[SigiloPay Webhook] Usuário pago ${email} registrado/atualizado no plano ${finalPlan}! (Senha preservada)`);
  } catch (dbErr) {
    console.warn('[SigiloPay Webhook] Aviso ao salvar usuário no Supabase:', dbErr);
  }

  // 2. REGISTRO 100% GARANTIDO DA COMISSÃO DO AFILIADO NO BANCO SUPABASE
  if (affiliateCode && plan !== 'taxa_antecipacao' && !plan?.startsWith('pack_') && plan !== 'creditos_ia' && plan !== 'ai_credits') {
    try {
      const isBumpsOnly = plan === 'bumps_only';
      const userPlan = (isBumpsOnly ? 'bumps_only' : (plan === 'monthly' ? 'monthly' : 'lifetime')) as 'monthly' | 'lifetime';
      const planBase = isBumpsOnly ? 0 : (userPlan === 'monthly' ? 89.90 : 179.90);
      const totalAmount = Number(total) || planBase;
      const sale = await dbRecordSale({
        affiliateCode,
        plan: userPlan,
        planPrice: planBase,
        bumps: safeBumps,
        bumpPrices: isBumpsOnly ? totalAmount : Math.max(0, totalAmount - planBase),
        totalAmount,
        customerName: name || email.split('@')[0],
        customerEmail: email,
        customerPhone: phone || undefined,
        customerCpf: cpf || undefined,
        transactionId: transactionId || undefined,
      });

      if (sale) {
        console.log(`[SigiloPay Webhook] 🎉 Venda de afiliado (${affiliateCode}) gravada no Supabase para ${email}! Comissão: R$ ${sale.commissionAmount}`);
      }
    } catch (affErr) {
      console.error('[SigiloPay Webhook] Erro ao registrar comissão de afiliado no Supabase:', affErr);
    }
  }

  return NextResponse.json({ 
    success: true, 
    message: "Pagamento aprovado, usuário ativado e comissão atribuída com sucesso!",
    email,
    affiliateCode: affiliateCode || null
  }, { status: 200 });
}
