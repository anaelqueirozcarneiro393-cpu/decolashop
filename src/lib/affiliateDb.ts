import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export interface Affiliate {
  id: string;
  name: string;
  code: string; // The URL slug used in ?af=code
  email: string;
  phone?: string;
  pixKey: string;
  pixKeyType: 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';
  commissionPercent: number; // e.g. 50 (for 50%)
  active: boolean;
  createdAt: number;
  totalRevenue: number;
  totalSalesCount: number;
  pendingCommission: number;
  paidCommission: number;
  lastPaidAt?: number;
}

export interface AffiliateSale {
  id: string;
  affiliateId: string;
  affiliateCode: string;
  affiliateName: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerCpf?: string;
  plan: 'monthly' | 'lifetime';
  planPrice: number;
  bumps: string[];
  bumpPrices: number;
  totalAmount: number;
  commissionPercent: number;
  commissionAmount: number;
  isSelfPurchase: boolean;
  status: 'confirmed' | 'paid_to_affiliate';
  createdAt: number;
  transactionId?: string;
}

export interface PendingPixTransaction {
  transactionId: string;
  clientIdentifier?: string;
  email: string;
  name?: string;
  phone?: string;
  cpf?: string;
  plan: string;
  planPrice?: number;
  bumps?: string[];
  bumpPrices?: number;
  total: number;
  affiliateCode?: string | null;
  password?: string;
  gateway?: string;
  createdAt: number;
}

const SUPABASE_STORE_LEGACY_KEY = 'system:affiliates_store_v1';
const EXPIRY_FAR_FUTURE = '2099-01-01T00:00:00Z';
const DELETED_AFFILIATE_PREFIX = 'affiliate_deleted:';

/**
 * Códigos de afiliados removidos pelo gerente (não são recriados pelo auto-heal)
 */
export async function dbGetDeletedAffiliateCodes(): Promise<Set<string>> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const { data } = await supabase
      .from('verification_tokens')
      .select('identifier')
      .like('identifier', `${DELETED_AFFILIATE_PREFIX}%`);
    return new Set((data || []).map(r => r.identifier.slice(DELETED_AFFILIATE_PREFIX.length)));
  } catch {
    return new Set();
  }
}

/**
 * Remove a marcação de afiliado removido (ao recadastrar o mesmo código)
 */
export async function dbUndeleteAffiliate(code: string): Promise<void> {
  const cleanCode = (code || '').trim().toLowerCase();
  if (!cleanCode) return;
  const supabase = getSupabaseAdmin('next_auth');
  await supabase.from('verification_tokens').delete().eq('identifier', `${DELETED_AFFILIATE_PREFIX}${cleanCode}`);
}

export const CANONICAL_AFFILIATES: Affiliate[] = [
  {
    id: 'af_rwjncwiofw_muzjd4ee',
    name: 'kaio',
    code: 'rwjncwiofw',
    email: 'kaiofredy2908@gmail.com',
    phone: '63992369341',
    pixKey: '63992369341',
    pixKeyType: 'phone',
    commissionPercent: 100,
    active: true,
    createdAt: 1791463921286,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_utmyhgftj_muyaxd8p',
    name: 'knzin',
    code: 'utmyhgftj',
    email: 'kaetrfjhdbnfgv@gmail.com',
    phone: '6399887245',
    pixKey: '6399887245',
    pixKeyType: 'phone',
    commissionPercent: 50,
    active: true,
    createdAt: 1791389288615,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_mhnfbcve_mv0gm2lf',
    name: 'David',
    code: 'mhnfbcve',
    email: 'kwfwfww@gmail.com',
    phone: '63993125382',
    pixKey: '63993125382',
    pixKeyType: 'phone',
    commissionPercent: 50,
    active: true,
    createdAt: 1791519774518,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_sgewqghwegw_muykl3gs',
    name: 'ghost',
    code: 'sgewqghwegw',
    email: 'wfgvwqvw8@gmail.com',
    phone: '63 9108-4577',
    pixKey: '63 9108-4577',
    pixKeyType: 'phone',
    commissionPercent: 50,
    active: true,
    createdAt: 1791405512609,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_rgefgrebehe_mv0cd7xb',
    name: 'relampa',
    code: 'rgefgrebehe',
    email: 'egeegewa8@gmail.com',
    phone: '61998562805',
    pixKey: '61998562805',
    pixKeyType: 'phone',
    commissionPercent: 50,
    active: true,
    createdAt: 1791512642884,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_iyujghnbcv_mv29xkq2',
    name: 'az',
    code: 'iyujghnbcv',
    email: '3qewgewqw@gmail.com',
    phone: '',
    pixKey: '3qewgewqw@gmail.com',
    pixKeyType: 'email',
    commissionPercent: 50,
    active: true,
    createdAt: 1791629831920,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  },
  {
    id: 'af_wegqgqwgwq_mvmwq6k8',
    name: 'golpistas saldo inexistente',
    code: 'wegqgqwgwq',
    email: 'ferreirahawer20@gmail.com',
    phone: '',
    pixKey: '',
    pixKeyType: 'random',
    commissionPercent: 50,
    active: true,
    createdAt: 1792877098155,
    totalRevenue: 0,
    totalSalesCount: 0,
    pendingCommission: 0,
    paidCommission: 0
  }
];

/**
 * 1. Obter todos os afiliados cadastrados diretamente do Supabase PostgreSQL
 */
export async function dbGetAffiliates(): Promise<Affiliate[]> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const { data, error } = await supabase
      .from('verification_tokens')
      .select('token')
      .like('identifier', 'affiliate:%');

    if (error) {
      console.error('[DB AFILIADOS] Erro ao buscar afiliados:', error);
      return CANONICAL_AFFILIATES;
    }

    const deletedCodes = await dbGetDeletedAffiliateCodes();
    const affiliatesMap = new Map<string, Affiliate>();
    for (const row of data || []) {
      try {
        const parsed = JSON.parse(row.token);
        if (parsed && parsed.code) {
          const clean = parsed.code.toLowerCase().trim();
          if (deletedCodes.has(clean)) continue;
          affiliatesMap.set(clean, parsed);
        }
      } catch {}
    }

    // Auto-heal & Garantia Perpétua: Assegura que todos os afiliados canônicos estão presentes
    // (exceto os que o gerente removeu de propósito)
    for (const canonical of CANONICAL_AFFILIATES) {
      const code = canonical.code.toLowerCase();
      if (deletedCodes.has(code)) continue;
      const existing = affiliatesMap.get(code);
      if (!existing) {
        affiliatesMap.set(code, { ...canonical });
        dbSaveAffiliate(canonical).catch(() => {});
      } else {
        // Se o afiliado veio com nome genérico "Afiliado MHNFBCVE", restaura o nome original correto
        if ((existing.name === `Afiliado ${code.toUpperCase()}` || !existing.name) && canonical.name) {
          existing.name = canonical.name;
          if (!existing.email && canonical.email) existing.email = canonical.email;
          if (!existing.phone && canonical.phone) existing.phone = canonical.phone;
          if (!existing.pixKey && canonical.pixKey) {
            existing.pixKey = canonical.pixKey;
            existing.pixKeyType = canonical.pixKeyType;
          }
          dbSaveAffiliate(existing).catch(() => {});
        }
        // Kaio tem sempre 100% de comissão garantida
        if (code === 'rwjncwiofw' && existing.commissionPercent !== 100) {
          existing.commissionPercent = 100;
          dbSaveAffiliate(existing).catch(() => {});
        }
      }
    }

    // Se a tabela ainda estiver vazia por qualquer motivo, tenta resgatar do legado
    if (affiliatesMap.size === 0) {
      const { data: legacy } = await supabase
        .from('verification_tokens')
        .select('token')
        .eq('identifier', SUPABASE_STORE_LEGACY_KEY)
        .maybeSingle();

      if (legacy?.token) {
        try {
          const parsedLegacy = JSON.parse(legacy.token);
          if (Array.isArray(parsedLegacy.affiliates) && parsedLegacy.affiliates.length > 0) {
            for (const a of parsedLegacy.affiliates) {
              await dbSaveAffiliate(a);
              affiliatesMap.set(a.code.toLowerCase().trim(), a);
            }
          }
        } catch {}
      }
    }

    const affiliates = Array.from(affiliatesMap.values());
    return affiliates.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (err) {
    console.error('[DB AFILIADOS] Exceção em dbGetAffiliates:', err);
    return CANONICAL_AFFILIATES;
  }
}

/**
 * 2. Salvar ou atualizar um afiliado diretamente no banco Supabase
 */
export async function dbSaveAffiliate(affiliate: Affiliate): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const cleanCode = (affiliate.code || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!cleanCode) return false;

    const identifier = `affiliate:${cleanCode}`;
    const token = JSON.stringify({
      ...affiliate,
      code: cleanCode
    });

    await supabase.from('verification_tokens').delete().eq('identifier', identifier);
    const { error } = await supabase.from('verification_tokens').insert({
      identifier,
      token,
      expires: EXPIRY_FAR_FUTURE
    });

    if (error) {
      console.error(`[DB AFILIADOS] Erro ao salvar afiliado ${cleanCode}:`, error);
      return false;
    }
    console.log(`[DB AFILIADOS] ✅ Afiliado "${cleanCode}" salvo no Supabase com sucesso.`);
    return true;
  } catch (err) {
    console.error('[DB AFILIADOS] Exceção ao salvar afiliado:', err);
    return false;
  }
}

export const AFFILIATE_CODE_ALIASES: Record<string, string> = {
  'kaio': 'rwjncwiofw',
  'kaiofredy': 'rwjncwiofw',
  'kaiofredy2908': 'rwjncwiofw',
  'knzin': 'utmyhgftj',
  'davi': 'mhnfbcve',
  'david': 'mhnfbcve',
  'az': 'iyujghnbcv',
  'relampa': 'rgefgrebehe',
  'ghost': 'sgewqghwegw'
};

export function resolveAffiliateCode(code: string): string {
  const clean = (code || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return AFFILIATE_CODE_ALIASES[clean] || clean;
}

/**
 * 3. Buscar um afiliado específico pelo código, alias ou nome
 */
export async function dbGetAffiliateByCode(code: string): Promise<Affiliate | null> {
  try {
    if (!code) return null;
    const clean = code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!clean) return null;

    const resolvedCode = AFFILIATE_CODE_ALIASES[clean] || clean;
    const supabase = getSupabaseAdmin('next_auth');

    const deletedCodes = await dbGetDeletedAffiliateCodes();
    if (deletedCodes.has(resolvedCode)) return null;

    // 1. Tenta por identificador direto no Supabase
    const { data } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', `affiliate:${resolvedCode}`)
      .maybeSingle();

    if (data?.token) {
      try {
        return JSON.parse(data.token);
      } catch {}
    }

    // 2. Busca abrangente por código, apelido, nome ou email
    const all = await dbGetAffiliates();
    const found = all.find(a => 
      a.code.toLowerCase() === resolvedCode ||
      a.code.toLowerCase() === clean ||
      a.name.toLowerCase().trim() === clean ||
      (a.email && a.email.toLowerCase().trim() === clean) ||
      a.id.toLowerCase() === clean
    );
    if (found) return found;

    return null;
  } catch {
    return null;
  }
}

/**
 * 4. Deletar afiliado no banco Supabase
 */
export async function dbDeleteAffiliate(codeOrId: string): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const clean = codeOrId.trim().toLowerCase();

    // Resolve o código a partir do ID (o painel envia o ID do afiliado)
    const affiliates = await dbGetAffiliates();
    const found = affiliates.find(a => a.id === codeOrId || a.code.toLowerCase() === clean);
    const code = (found?.code || clean).toLowerCase();

    await supabase.from('verification_tokens').delete().eq('identifier', `affiliate:${code}`);
    if (code === 'rwjncwiofw') {
      await supabase.from('verification_tokens').delete().eq('identifier', 'affiliate:kaio');
    }

    // Marca como removido para o auto-heal e o auto-cadastro em vendas não recriarem
    await supabase.from('verification_tokens').delete().eq('identifier', `${DELETED_AFFILIATE_PREFIX}${code}`);
    const { error } = await supabase.from('verification_tokens').insert({
      identifier: `${DELETED_AFFILIATE_PREFIX}${code}`,
      token: JSON.stringify({ deletedAt: Date.now(), id: found?.id || codeOrId }),
      expires: EXPIRY_FAR_FUTURE
    });
    if (error) {
      console.error(`[DB AFILIADOS] Erro ao marcar afiliado ${code} como removido:`, error);
      return false;
    }
    console.log(`[DB AFILIADOS] Afiliado "${code}" removido.`);
    return true;
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao remover afiliado:', err);
    return false;
  }
}

/**
 * 4.1 Recalcular a comissão das vendas ainda NÃO pagas de um afiliado com um novo percentual
 * (o painel conta como "a pagar" toda venda com status diferente de 'paid_to_affiliate')
 */
export async function dbRepriceUnpaidSales(affiliateCode: string, commissionPercent: number): Promise<number> {
  const code = resolveAffiliateCode(affiliateCode);
  const supabase = getSupabaseAdmin('next_auth');
  const { data: rows } = await supabase
    .from('verification_tokens')
    .select('identifier, token')
    .like('identifier', 'affiliate_sale:%');
  let updatedCount = 0;

  for (const row of rows || []) {
    let s: AffiliateSale;
    try { s = JSON.parse(row.token); } catch { continue; }
    // Mesmo critério do painel para "a pagar": tudo que ainda não foi pago ao afiliado
    if (resolveAffiliateCode(s.affiliateCode || '') !== code || s.status === 'paid_to_affiliate') continue;
    const commissionAmount = Number((((s.totalAmount || 0) * commissionPercent) / 100).toFixed(2));
    if (s.commissionPercent === commissionPercent && s.commissionAmount === commissionAmount) continue;

    const key = row.identifier;
    const { error } = await supabase
      .from('verification_tokens')
      .update({ token: JSON.stringify({ ...s, commissionPercent, commissionAmount }) })
      .eq('identifier', key);
    if (error) {
      console.error(`[DB AFILIADOS] Erro ao recalcular comissão da venda ${key}:`, error);
    } else {
      updatedCount++;
    }
  }
  return updatedCount;
}

/**
 * 5. Obter todas as vendas de afiliados registradas no banco Supabase
 */
export async function dbGetSales(): Promise<AffiliateSale[]> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const { data, error } = await supabase
      .from('verification_tokens')
      .select('token')
      .like('identifier', 'affiliate_sale:%');

    if (error) {
      console.error('[DB AFILIADOS] Erro ao buscar vendas:', error);
      return [];
    }

    const sales: AffiliateSale[] = [];
    for (const row of data || []) {
      try {
        const parsed = JSON.parse(row.token);
        if (parsed && parsed.id) {
          sales.push(parsed);
        }
      } catch {}
    }

    return sales.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (err) {
    console.error('[DB AFILIADOS] Exceção em dbGetSales:', err);
    return [];
  }
}

/**
 * 6. Gravar venda de afiliado no banco Supabase (100% permanente e à prova de perda)
 */
export async function dbRecordSale(params: {
  affiliateCode: string;
  plan: 'monthly' | 'lifetime';
  planPrice: number;
  bumps?: string[];
  bumpPrices?: number;
  totalAmount: number;
  customerName?: string;
  customerEmail: string;
  customerPhone?: string;
  customerCpf?: string;
  transactionId?: string;
}): Promise<AffiliateSale | null> {
  const planStr = String(params.plan || '').toLowerCase();
  if (
    planStr === 'taxa_antecipacao' ||
    planStr.startsWith('pack_') ||
    planStr === 'creditos_ia' ||
    planStr === 'ai_credits' ||
    planStr.includes('credit')
  ) {
    console.log(`[DB AFILIADOS] Transação de créditos/taxa (${planStr}). 0% comissão, 100% da plataforma.`);
    return null;
  }

  const cleanCode = resolveAffiliateCode(params.affiliateCode);
  if (!cleanCode) return null;

  const cleanEmail = (params.customerEmail || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  if ((await dbGetDeletedAffiliateCodes()).has(cleanCode)) {
    console.log(`[DB AFILIADOS] Afiliado "${cleanCode}" foi removido. Venda de ${cleanEmail} não gera comissão.`);
    return null;
  }

  const supabase = getSupabaseAdmin('next_auth');

  // 1. Verificação contra duplicatas
  // 1.1 Se tem transactionId, verifica por chave direta
  if (params.transactionId) {
    const saleIdKey = `affiliate_sale:${params.transactionId}`;
    const { data: existingTx } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', saleIdKey)
      .maybeSingle();

    if (existingTx?.token) {
      try {
        console.log(`[DB AFILIADOS] Venda com transactionId ${params.transactionId} já existente no Supabase.`);
        return JSON.parse(existingTx.token);
      } catch {}
    }
  }

  // 1.2 Verificação por email: impede duplicatas para o mesmo cliente
  const { data: customerSales } = await supabase
    .from('verification_tokens')
    .select('identifier, token')
    .like('identifier', 'affiliate_sale:%');

  let existingGhostKey: string | null = null;
  let existingCustomerSale: AffiliateSale | null = null;

  for (const row of customerSales || []) {
    try {
      const s = JSON.parse(row.token);
      if (s.customerEmail && s.customerEmail.toLowerCase().trim() === cleanEmail) {
        if (params.transactionId && s.transactionId === params.transactionId) {
          return s;
        }
        if (!s.transactionId || row.identifier.startsWith('affiliate_sale:sale_af_')) {
          existingGhostKey = row.identifier;
        } else {
          existingCustomerSale = s;
        }
      }
    } catch {}
  }

  // Se a nova requisição NÃO tem transactionId, mas o cliente já possui uma venda real confirmada:
  if (!params.transactionId && existingCustomerSale) {
    console.log(`[DB AFILIADOS] Cliente ${cleanEmail} já possui venda confirmada. Ignorando gravação sem transactionId.`);
    return existingCustomerSale;
  }

  // Se há um registro fantasma antigo e agora chegou a venda real com transactionId:
  if (existingGhostKey && params.transactionId) {
    console.log(`[DB AFILIADOS] Substituindo registro temporário ${existingGhostKey} pela venda real com TxId ${params.transactionId}`);
    await supabase.from('verification_tokens').delete().eq('identifier', existingGhostKey);
  }

  // 2. Busca ou auto-provisiona o afiliado no banco Supabase
  let affiliate = await dbGetAffiliateByCode(cleanCode);
  const isKaio = cleanCode === 'rwjncwiofw' || cleanCode === 'kaio';

  if (!affiliate) {
    console.log(`[DB AFILIADOS] Código "${cleanCode}" não existia no banco. Auto-cadastrando parceiro...`);
    affiliate = {
      id: `af_${cleanCode}_${Date.now().toString(36)}`,
      name: isKaio ? 'kaio' : `Afiliado ${cleanCode.toUpperCase()}`,
      code: cleanCode,
      email: isKaio ? 'kaiofredy2908@gmail.com' : '',
      pixKey: isKaio ? '63992369341' : '',
      pixKeyType: isKaio ? 'phone' : 'random',
      commissionPercent: isKaio ? 100 : 50,
      active: true,
      createdAt: Date.now(),
      totalRevenue: 0,
      totalSalesCount: 0,
      pendingCommission: 0,
      paidCommission: 0,
    };
    await dbSaveAffiliate(affiliate);
  }

  // Garante que o dono Kaio tem 100% de comissão
  if (isKaio && affiliate.commissionPercent !== 100) {
    affiliate.commissionPercent = 100;
  }

  // 3. Calcula comissões
  const commissionPercent = affiliate.commissionPercent ?? (isKaio ? 100 : 50);
  const totalAmount = Number(params.totalAmount) || (params.plan === 'monthly' ? 89.90 : 179.90);
  const commissionAmount = Number(((totalAmount * commissionPercent) / 100).toFixed(2));
  const isSelfPurchase = affiliate.email ? cleanEmail === affiliate.email.toLowerCase().trim() : false;

  const saleId = `sale_af_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const finalSaleKey = `affiliate_sale:${params.transactionId || saleId}`;

  const newSale: AffiliateSale = {
    id: saleId,
    affiliateId: affiliate.id,
    affiliateCode: affiliate.code,
    affiliateName: affiliate.name,
    customerName: params.customerName || cleanEmail.split('@')[0],
    customerEmail: cleanEmail,
    customerPhone: params.customerPhone,
    customerCpf: params.customerCpf,
    plan: params.plan,
    planPrice: params.planPrice || (params.plan === 'monthly' ? 89.90 : 179.90),
    bumps: params.bumps || [],
    bumpPrices: params.bumpPrices || 0,
    totalAmount,
    commissionPercent,
    commissionAmount,
    isSelfPurchase,
    status: 'confirmed',
    createdAt: Date.now(),
    transactionId: params.transactionId
  };

  // 4. Salva a venda como registro único no Supabase
  await supabase.from('verification_tokens').delete().eq('identifier', finalSaleKey);
  await supabase.from('verification_tokens').insert({
    identifier: finalSaleKey,
    token: JSON.stringify(newSale),
    expires: EXPIRY_FAR_FUTURE
  });

  // 5. Atualiza métricas acumuladas do afiliado no Supabase baseando-se estritamente nas vendas reais gravadas
  const { data: allAffSales } = await supabase
    .from('verification_tokens')
    .select('token')
    .like('identifier', 'affiliate_sale:%');

  let totalRev = 0;
  let count = 0;
  let pendingComm = 0;
  let paidComm = 0;

  for (const row of allAffSales || []) {
    try {
      const s = JSON.parse(row.token);
      if (s.affiliateCode && (s.affiliateCode.toLowerCase() === affiliate.code.toLowerCase() || (isKaio && (s.affiliateCode.toLowerCase() === 'kaio' || s.affiliateCode.toLowerCase() === 'rwjncwiofw')))) {
        totalRev += (s.totalAmount || 0);
        count += 1;
        if (s.status === 'paid_to_affiliate') {
          paidComm += (s.commissionAmount || 0);
        } else {
          pendingComm += (s.commissionAmount || 0);
        }
      }
    } catch {}
  }

  affiliate.totalRevenue = Number(totalRev.toFixed(2));
  affiliate.totalSalesCount = count;
  affiliate.pendingCommission = Number(pendingComm.toFixed(2));
  affiliate.paidCommission = Number(paidComm.toFixed(2));
  await dbSaveAffiliate(affiliate);

  // Se Kaio, também atualiza o alias kaio com as mesmas métricas
  if (isKaio) {
    await supabase.from('verification_tokens').delete().eq('identifier', 'affiliate:kaio');
    await supabase.from('verification_tokens').insert({
      identifier: 'affiliate:kaio',
      token: JSON.stringify({
        ...affiliate,
        code: 'kaio',
        name: 'kaio (alias)'
      }),
      expires: EXPIRY_FAR_FUTURE
    });
  }

  // 6. Limpa transação pendente se houver
  if (params.transactionId) {
    await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix:${params.transactionId}`);
  }
  await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix_email:${cleanEmail}`);

  // 7. Vincula perpetuamente o lead
  await dbBindLead(cleanEmail, cleanCode);

  console.log(`[DB AFILIADOS] 🎉 VENDA GRAVADA NO SUPABASE: Afiliado "${cleanCode}" | Cliente: ${cleanEmail} | Total: R$ ${totalAmount} | Comissão: R$ ${commissionAmount}`);
  return newSale;
}

/**
 * 7. Salvar transação Pix pendente no banco Supabase
 */
export async function dbSavePendingPix(tx: PendingPixTransaction): Promise<void> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const txToken = JSON.stringify(tx);

    // Salva pela chave principal da transação
    await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix:${tx.transactionId}`);
    await supabase.from('verification_tokens').insert({
      identifier: `pending_pix:${tx.transactionId}`,
      token: txToken,
      expires: EXPIRY_FAR_FUTURE
    });

    // Salva índice por clientIdentifier se existir
    if (tx.clientIdentifier && tx.clientIdentifier !== tx.transactionId) {
      await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix_client:${tx.clientIdentifier}`);
      await supabase.from('verification_tokens').insert({
        identifier: `pending_pix_client:${tx.clientIdentifier}`,
        token: txToken,
        expires: EXPIRY_FAR_FUTURE
      });
    }

    // Salva índice por email do cliente
    if (tx.email) {
      const cleanEmail = tx.email.toLowerCase().trim();
      await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix_email:${cleanEmail}`);
      await supabase.from('verification_tokens').insert({
        identifier: `pending_pix_email:${cleanEmail}`,
        token: txToken,
        expires: EXPIRY_FAR_FUTURE
      });

      // Se há afiliado, já amarra o lead
      if (tx.affiliateCode) {
        await dbBindLead(cleanEmail, tx.affiliateCode);
      }
    }

    console.log(`[DB AFILIADOS] Transação pendente gravada no Supabase: ${tx.transactionId} (${tx.email}) -> Afiliado: ${tx.affiliateCode || 'Nenhum'}`);
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao gravar transação pendente no Supabase:', err);
  }
}

/**
 * 8. Buscar transação pendente por transactionId, clientIdentifier ou e-mail
 */
export async function dbGetPendingPix(idOrEmail: string): Promise<PendingPixTransaction | null> {
  try {
    if (!idOrEmail) return null;
    const clean = idOrEmail.trim().toLowerCase();
    const supabase = getSupabaseAdmin('next_auth');

    // 1. Tenta por ID direto
    const { data: byId } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', `pending_pix:${idOrEmail.trim()}`)
      .maybeSingle();

    if (byId?.token) {
      try { return JSON.parse(byId.token); } catch {}
    }

    // 2. Tenta por clientIdentifier
    const { data: byClient } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', `pending_pix_client:${idOrEmail.trim()}`)
      .maybeSingle();

    if (byClient?.token) {
      try { return JSON.parse(byClient.token); } catch {}
    }

    // 3. Tenta por email
    const { data: byEmail } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', `pending_pix_email:${clean}`)
      .maybeSingle();

    if (byEmail?.token) {
      try { return JSON.parse(byEmail.token); } catch {}
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * 9. Obter todas as transações pendentes para exibição no painel
 */
export async function dbGetPendingPixList(): Promise<PendingPixTransaction[]> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const { data } = await supabase
      .from('verification_tokens')
      .select('identifier, token')
      .like('identifier', 'pending_pix:%');

    const list: PendingPixTransaction[] = [];
    const seenTxIds = new Set<string>();
    for (const row of data || []) {
      if (row.identifier.startsWith('pending_pix_client:') || row.identifier.startsWith('pending_pix_email:')) {
        continue;
      }
      try {
        const parsed = JSON.parse(row.token);
        if (parsed && parsed.transactionId && !seenTxIds.has(parsed.transactionId)) {
          seenTxIds.add(parsed.transactionId);
          list.push(parsed);
        }
      } catch {}
    }

    return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

/**
 * 10. Amarrar lead a um afiliado de forma perpétua no Supabase
 */
export async function dbBindLead(email: string, affiliateCode: string): Promise<void> {
  try {
    const cleanEmail = (email || '').toLowerCase().trim();
    const cleanCode = resolveAffiliateCode(affiliateCode);
    if (!cleanEmail || !cleanCode || !cleanEmail.includes('@')) return;

    const supabase = getSupabaseAdmin('next_auth');
    const identifier = `lead_affiliate:${cleanEmail}`;

    await supabase.from('verification_tokens').delete().eq('identifier', identifier);
    await supabase.from('verification_tokens').insert({
      identifier,
      token: cleanCode,
      expires: EXPIRY_FAR_FUTURE
    });

    console.log(`[DB AFILIADOS] Lead "${cleanEmail}" vinculado perpetuamente ao afiliado "${cleanCode}" no Supabase.`);
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao vincular lead:', err);
  }
}

/**
 * 11. Recuperar o afiliado vinculado a um e-mail no Supabase
 */
export async function dbGetLeadAffiliate(email: string): Promise<string | null> {
  try {
    const cleanEmail = (email || '').toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes('@')) return null;

    const supabase = getSupabaseAdmin('next_auth');
    const { data } = await supabase
      .from('verification_tokens')
      .select('token')
      .eq('identifier', `lead_affiliate:${cleanEmail}`)
      .maybeSingle();

    return data?.token ? data.token.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * 12. Marcar comissão como paga no banco Supabase
 */
export async function dbMarkCommissionPaid(affiliateIdOrCode: string): Promise<boolean> {
  try {
    const affiliates = await dbGetAffiliates();
    const cleanId = (affiliateIdOrCode || '').toLowerCase().trim();
    const aff = affiliates.find(a => a.id.toLowerCase() === cleanId || a.code.toLowerCase() === cleanId);
    if (!aff) {
      console.warn(`[DB AFILIADOS] Afiliado ${affiliateIdOrCode} não encontrado para repasse.`);
      return false;
    }

    // Atualiza status de todas as vendas pendentes associadas para 'paid_to_affiliate'
    const sales = await dbGetSales();
    const supabase = getSupabaseAdmin('next_auth');
    const isKaioAff = aff.code.toLowerCase() === 'rwjncwiofw' || aff.code.toLowerCase() === 'kaio';

    let paidCount = 0;
    let paidAmount = 0;

    for (const s of sales) {
      const isTargetSale = 
        s.affiliateId === aff.id || 
        s.affiliateCode?.toLowerCase() === aff.code.toLowerCase() ||
        (isKaioAff && (s.affiliateCode?.toLowerCase() === 'rwjncwiofw' || s.affiliateCode?.toLowerCase() === 'kaio'));

      if (isTargetSale && s.status !== 'paid_to_affiliate') {
        const updatedSale = { ...s, status: 'paid_to_affiliate' as const, paidAt: Date.now() };
        const key = `affiliate_sale:${s.transactionId || s.id}`;
        await supabase.from('verification_tokens').delete().eq('identifier', key);
        await supabase.from('verification_tokens').insert({
          identifier: key,
          token: JSON.stringify(updatedSale),
          expires: EXPIRY_FAR_FUTURE
        });
        paidCount++;
        paidAmount += (s.commissionAmount || 0);
      }
    }

    aff.paidCommission = Number(((aff.paidCommission || 0) + paidAmount).toFixed(2));
    aff.pendingCommission = 0;
    aff.lastPaidAt = Date.now();
    await dbSaveAffiliate(aff);

    console.log(`[DB AFILIADOS] Repasse de R$ ${paidAmount.toFixed(2)} (${paidCount} vendas) quitado com sucesso para ${aff.name} no Supabase.`);
    return true;
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao pagar comissão no banco:', err);
    return false;
  }
}

/**
 * 12.1 Marcar uma única venda específica como paga no banco Supabase
 */
export async function dbMarkSalePaid(saleId: string): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const sales = await dbGetSales();
    const target = sales.find(s => s.id === saleId || s.transactionId === saleId);
    if (!target) return false;

    const updatedSale = { ...target, status: 'paid_to_affiliate' as const, paidAt: Date.now() };
    const key = `affiliate_sale:${target.transactionId || target.id}`;
    await supabase.from('verification_tokens').delete().eq('identifier', key);
    await supabase.from('verification_tokens').insert({
      identifier: key,
      token: JSON.stringify(updatedSale),
      expires: EXPIRY_FAR_FUTURE
    });
    console.log(`[DB AFILIADOS] Venda individual ${saleId} marcada como paga com sucesso!`);
    return true;
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao marcar venda individual como paga:', err);
    return false;
  }
}

/**
 * 13. Recalcular todas as métricas de todos os afiliados no Supabase
 * baseado estritamente nas vendas reais que estão na tabela verification_tokens (affiliate_sale:*)
 */
export async function dbRecalculateAllAffiliatesMetrics(): Promise<void> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const [rawAffiliates, rawSales] = await Promise.all([
      dbGetAffiliates(),
      dbGetSales()
    ]);

    for (const aff of rawAffiliates) {
      if (!aff || !aff.code) continue;
      const isKaio = aff.code.toLowerCase() === 'rwjncwiofw' || aff.code.toLowerCase() === 'kaio';
      
      const affSales = (rawSales || []).filter(s => {
        if (!s || !s.affiliateCode) return false;
        const c = s.affiliateCode.toLowerCase();
        if (isKaio) {
          return c === 'rwjncwiofw' || c === 'kaio';
        }
        return c === aff.code.toLowerCase();
      });

      const totalRev = affSales.reduce((acc, s) => acc + (s.totalAmount || 0), 0);
      const count = affSales.length;
      const pendingComm = affSales.filter(s => s.status !== 'paid_to_affiliate').reduce((acc, s) => acc + (s.commissionAmount || 0), 0);
      const paidComm = affSales.filter(s => s.status === 'paid_to_affiliate').reduce((acc, s) => acc + (s.commissionAmount || 0), 0);

      aff.totalRevenue = Number(totalRev.toFixed(2));
      aff.totalSalesCount = count;
      aff.pendingCommission = Number(pendingComm.toFixed(2));
      aff.paidCommission = Number(paidComm.toFixed(2));

      await dbSaveAffiliate(aff);

      if (isKaio && aff.code === 'rwjncwiofw') {
        await supabase.from('verification_tokens').delete().eq('identifier', 'affiliate:kaio');
        await supabase.from('verification_tokens').insert({
          identifier: 'affiliate:kaio',
          token: JSON.stringify({
            ...aff,
            code: 'kaio',
            name: 'kaio (alias)'
          }),
          expires: EXPIRY_FAR_FUTURE
        });
      }
    }
    console.log('[DB AFILIADOS] ✅ Métricas de todos os parceiros recalculadas com sucesso no Supabase.');
  } catch (err) {
    console.error('[DB AFILIADOS] Erro ao recalcular métricas de afiliados:', err);
  }
}

export interface ReassignSaleParams {
  saleId?: string;
  customerEmail: string;
  newAffiliateCode: string; // '__direct__', 'none', 'direct', '' or valid affiliate code
  plan?: 'monthly' | 'lifetime';
  totalAmount?: number;
  customerName?: string;
}

/**
 * 14. Reatribuir uma venda ou transformar em Venda Direta da Plataforma
 */
export async function dbReassignSale(params: ReassignSaleParams): Promise<{
  success: boolean;
  sale?: AffiliateSale | null;
  message: string;
}> {
  try {
    const supabase = getSupabaseAdmin('next_auth');
    const cleanEmail = (params.customerEmail || '').toLowerCase().trim();
    if (!cleanEmail) {
      throw new Error('E-mail do cliente é obrigatório.');
    }

    const rawTargetCode = (params.newAffiliateCode || '').toLowerCase().trim();
    const isDirect = !rawTargetCode || rawTargetCode === '__direct__' || rawTargetCode === 'none' || rawTargetCode === 'direct';

    // 1. Localizar venda(s) existente(s) no Supabase (incluindo possíveis duplicatas)
    const { data: allSaleRows } = await supabase
      .from('verification_tokens')
      .select('identifier, token')
      .like('identifier', 'affiliate_sale:%');

    const matchingRows: { identifier: string; sale: AffiliateSale }[] = [];

    for (const row of allSaleRows || []) {
      try {
        const s: AffiliateSale = JSON.parse(row.token);
        if (params.saleId && (s.id === params.saleId || s.transactionId === params.saleId || row.identifier === `affiliate_sale:${params.saleId}`)) {
          matchingRows.push({ identifier: row.identifier, sale: s });
          continue;
        }
        if (s.customerEmail && s.customerEmail.toLowerCase().trim() === cleanEmail) {
          matchingRows.push({ identifier: row.identifier, sale: s });
        }
      } catch {}
    }

    const matchedRow = matchingRows[0] || null;
    const existingSale = matchingRows[0]?.sale || null;

    // CASO 1: Transformar em Venda Direta da Plataforma (Remover comissão)
    if (isDirect) {
      // Remove todas as ocorrências desta venda (evita qualquer duplicata persistente)
      for (const m of matchingRows) {
        await supabase.from('verification_tokens').delete().eq('identifier', m.identifier);
      }
      // Remove o vínculo perpétuo de lead para não re-atribuir no futuro
      await supabase.from('verification_tokens').delete().eq('identifier', `lead_affiliate:${cleanEmail}`);
      await supabase.from('verification_tokens').delete().eq('identifier', `pending_pix_email:${cleanEmail}`);

      // Recalcula métricas de todos os afiliados
      await dbRecalculateAllAffiliatesMetrics();

      return {
        success: true,
        sale: null,
        message: 'Venda convertida em Venda Direta da Plataforma com sucesso! Nenhuma comissão será repassada.'
      };
    }

    // CASO 2: Atribuir ou Transferir para um Afiliado
    const cleanCode = rawTargetCode.replace(/[^a-z0-9_-]/g, '');
    let affiliate = await dbGetAffiliateByCode(cleanCode);

    if (!affiliate) {
      return {
        success: false,
        message: `Afiliado "${rawTargetCode}" não encontrado. Escolha um dos afiliados cadastrados.`
      };
    }

    const isKaio = affiliate.code === 'rwjncwiofw' || affiliate.code === 'kaio';
    const commissionPercent = affiliate.commissionPercent ?? (isKaio ? 100 : 50);

    let finalSale: AffiliateSale;

    if (existingSale && matchedRow) {
      // Se houver mais de uma linha da mesma venda, exclui as duplicatas
      for (let i = 1; i < matchingRows.length; i++) {
        await supabase.from('verification_tokens').delete().eq('identifier', matchingRows[i].identifier);
      }

      // Atualiza venda existente
      const updatedTotalAmount = Number(params.totalAmount) || existingSale.totalAmount;
      const commissionAmount = Number(((updatedTotalAmount * commissionPercent) / 100).toFixed(2));
      const isSelfPurchase = affiliate.email ? cleanEmail === affiliate.email.toLowerCase().trim() : false;

      finalSale = {
        ...existingSale,
        affiliateId: affiliate.id,
        affiliateCode: affiliate.code,
        affiliateName: affiliate.name,
        commissionPercent,
        commissionAmount,
        isSelfPurchase,
        totalAmount: updatedTotalAmount,
        customerName: params.customerName || existingSale.customerName,
        plan: params.plan || existingSale.plan
      };

      await supabase.from('verification_tokens').delete().eq('identifier', matchedRow.identifier);
      await supabase.from('verification_tokens').insert({
        identifier: matchedRow.identifier,
        token: JSON.stringify(finalSale),
        expires: EXPIRY_FAR_FUTURE
      });
    } else {
      // Cria nova venda associada a este usuário
      const plan = params.plan || 'lifetime';
      const planPrice = plan === 'monthly' ? 89.90 : 179.90;
      const totalAmount = Number(params.totalAmount) || planPrice;
      const commissionAmount = Number(((totalAmount * commissionPercent) / 100).toFixed(2));
      const isSelfPurchase = affiliate.email ? cleanEmail === affiliate.email.toLowerCase().trim() : false;
      const saleId = `sale_af_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const key = `affiliate_sale:${saleId}`;

      finalSale = {
        id: saleId,
        affiliateId: affiliate.id,
        affiliateCode: affiliate.code,
        affiliateName: affiliate.name,
        customerName: params.customerName || cleanEmail.split('@')[0],
        customerEmail: cleanEmail,
        plan,
        planPrice,
        bumps: [],
        bumpPrices: Math.max(0, Number((totalAmount - planPrice).toFixed(2))),
        totalAmount,
        commissionPercent,
        commissionAmount,
        isSelfPurchase,
        status: 'confirmed',
        createdAt: Date.now()
      };

      await supabase.from('verification_tokens').insert({
        identifier: key,
        token: JSON.stringify(finalSale),
        expires: EXPIRY_FAR_FUTURE
      });
    }

    // Amarra o lead no novo afiliado
    await dbBindLead(cleanEmail, affiliate.code);

    // Recalcula métricas de todos os afiliados
    await dbRecalculateAllAffiliatesMetrics();

    return {
      success: true,
      sale: finalSale,
      message: `Venda atribuída com sucesso ao afiliado ${affiliate.name} (${affiliate.code})!`
    };
  } catch (err: any) {
    console.error('[DB AFILIADOS] Erro em dbReassignSale:', err);
    return {
      success: false,
      message: err.message || 'Erro ao reatribuir venda de afiliado'
    };
  }
}

