// 문서 화면(index)과 인쇄 화면(print)이 함께 쓰는 금액 함수

function won(n){ return (Number(n)||0).toLocaleString('ko-KR'); }

// 숫자 → 한글 금액 (예: 2420000 → 이백사십이만)
function korNum(n){
  n = Math.floor(Number(n)||0);
  if(!n) return '영';
  const D = ['','일','이','삼','사','오','육','칠','팔','구'], S = ['','십','백','천'], B = ['','만','억','조'];
  let out = '', g = 0;
  while(n > 0){
    const part = n % 10000;
    if(part){
      let s = '';
      String(part).padStart(4,'0').split('').forEach((c,i) => {
        const v = +c, u = 3 - i;
        if(!v) return;
        s += (v === 1 && u > 0 ? '' : D[v]) + S[u];
      });
      if(part === 1 && g > 0) s = '일';
      out = s + B[g] + out;
    }
    n = Math.floor(n / 10000); g++;
  }
  return out;
}

// 부가세: 'excluded' 별도(10% 더함) · 'included' 포함 · 'none' 없음(현금 등)
function itemTax(amount, vatMode){ return vatMode === 'none' ? 0 : Math.round(amount * 0.1); }
function vatLabel(vatMode){ return {included:'부가세포함', none:'부가세 없음'}[vatMode] || '부가세별도'; }

// 품목 합계: 공급가액, 세액, 합계
function sumItems(items, vatMode){
  let supply = 0, tax = 0;
  (items||[]).forEach(it => { const a = Math.round((+it.qty||0)*(+it.price||0)); supply += a; tax += itemTax(a, vatMode); });
  return {supply, tax, total: supply + tax};
}

// 입금계좌: 설정에 한 줄에 하나씩 · 문서마다 고른 계좌 (명세서는 안 고르면 첫 번째 계좌)
function bankList(co){ return String(co.bank || '').split('\n').map(s => s.trim()).filter(Boolean); }
function docBank(doc, co){
  const d = doc.data || {};
  if('bank' in d) return d.bank || '';
  return doc.doc_type === 'statement' ? (bankList(co)[0] || '') : '';
}

// ── 하자보증 이행각서 (화면 · 인쇄 공용 — 엑셀·한글은 exports.py에 같은 규칙) ──
const WARRANTY_TITLE = '하자보증 이행각서';
const WARRANTY_BODY = `1. 하자담보기간 안에 당사가 시공한 부분에 하자가 생기면, 통지를 받은 즉시 당사 비용으로 보수하겠습니다.

2. 당사가 정당한 사유 없이 하자를 보수하지 않으면, 다른 업체를 통해 보수하고 든 비용을 하자보증금액 범위 안에서 당사가 부담하겠습니다.

3. 사용자 과실, 천재지변, 정전·낙뢰, 이물질 유입, 소모품의 자연 마모처럼 당사의 시공과 관계없는 고장은 하자보수 대상에서 제외합니다.`;

// 6 → 6개월, 12 → 1년, 18 → 1년 6개월
function monthsLabel(m){
  m = Number(m) || 0;
  const y = Math.floor(m / 12), r = m % 12;
  return [y && y + '년', r && r + '개월'].filter(Boolean).join(' ');
}
// 시작일부터 m개월이 되는 마지막 날 (2026-12-24, 12 → 2027-12-23)
function warrantyEnd(start, m){
  const [y, mo, d] = String(start || '').split('-').map(Number);
  if(!d || !(m > 0)) return '';
  const last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, mo - 1 + m, d > last ? last : d - 1));
  return t.toISOString().slice(0, 10);
}
function warrantyPeriod(d){
  const f = v => { const [y, m, dd] = v.split('-'); return `${y}년 ${+m}월 ${+dd}일`; };
  const label = monthsLabel(d.warranty_months), s = d.warranty_start, e = d.warranty_end;
  if(!s || !e) return label ? `준공일로부터 ${label}` : '';
  const same = label && warrantyEnd(s, +d.warranty_months) === e;
  return `${f(s)} ~ ${f(e)}` + (same ? ` (${s === d.end_date ? '준공일로부터 ' : ''}${label})` : '');
}
// 하자보증금액 = 계약금액(부가세 포함) × 보증금율
function warrantyBond(supply, vatMode, rate){
  supply = Number(supply) || 0;
  const total = supply + (vatMode === 'excluded' ? Math.round(supply * 0.1) : 0);
  return Math.round(total * (Number(rate) || 0) / 100);
}
function warrantyRows(doc){
  const d = doc.data, amt = +doc.supply_amount || 0, bond = +d.bond_amount || 0;
  const f = v => { if(!v) return ''; const [y, m, dd] = v.split('-'); return `${y}년 ${+m}월 ${+dd}일`; };
  const auto = d.vat_mode === 'excluded' && bond === warrantyBond(amt, d.vat_mode, d.bond_rate);
  return [['공사명', doc.title], ['계약금액', amt ? `일금 ${korNum(amt)}원정 (₩${won(amt)}, ${vatLabel(d.vat_mode)})` : ''],
    ['계약일자', f(d.contract_date)], ['준공일자', f(d.end_date)], ['하자담보기간', warrantyPeriod(d)],
    ['하자보증금율', bond && +d.bond_rate ? `계약금액의 ${+d.bond_rate}%${auto ? ' (부가세 포함 금액 기준)' : ''}` : ''],
    ['하자보증금액', bond ? `일금 ${korNum(bond)}원정 (₩${won(bond)})` : '']].filter(([, v]) => v);
}
function warrantyLead(d){
  return d.in_lieu ? '당사는 위 공사의 하자이행보증증권을 대신하여 이 각서를 제출하며, 하자담보기간 동안 아래 사항을 성실히 이행할 것을 각서합니다.'
    : '당사는 위 공사에 대하여 하자담보기간 동안 아래 사항을 성실히 이행할 것을 각서합니다.';
}
