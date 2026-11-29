import React, { useState, useRef, useContext, createContext, useCallback, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import { AreaChart, Area, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
// ============================================================
// 우리집 가계부 App
// ============================================================
const APP_VERSION = "1.10.64";

// ══════════════════════════════════════════════════════════════
// Supabase 클라이언트 (SDK)
// ══════════════════════════════════════════════════════════════
const SUPABASE_URL      = "https://pzuoyfqghouuvjwjqmwt.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB6dW95ZnFnaG91dXZqd2pxbXd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNDMwODUsImV4cCI6MjA5NjYxOTA4NX0.smTYOByqSCGorBi8PseDOegvysCgUukl7yHlupORVxY";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  }
});




// sb 헬퍼 - SDK 래퍼 (SDK가 자체적으로 세션 관리)
const sb = {
  async select(table, query="", token=null) {
    let req = supabase.from(table).select("*");
    if (query) {
      query.split("&").forEach(part => {
        if (!part) return;
        const eqMatch = part.match(/^(.+)=eq\.(.+)$/);
        const orderMatch = part.match(/^order=(.+)\.(.+)$/);
        const limitMatch = part.match(/^limit=(\d+)$/);
        const inMatch = part.match(/^(.+)=in\.\((.+)\)$/);
        const isMatch = part.match(/^(.+)=is\.(.+)$/);
        if (eqMatch) req = req.eq(eqMatch[1], eqMatch[2]);
        else if (orderMatch) req = req.order(orderMatch[1], { ascending: orderMatch[2] !== "desc" });
        else if (limitMatch) req = req.limit(parseInt(limitMatch[1]));
        else if (inMatch) req = req.in(inMatch[1], inMatch[2].split(","));
        else if (isMatch) req = isMatch[2] === "null" ? req.is(isMatch[1], null) : req.not(isMatch[1], "is", null);
      });
    }
    const { data, error } = await req;
    if (error) throw new Error(error.message);
    return data || [];
  },

  async insert(table, data, token) {
    const { data: result, error } = await supabase.from(table).insert(data).select();
    if (error) throw new Error(error.message);
    return result || [];
  },

  async update(table, data, match, token) {
    let req = supabase.from(table).update(data);
    Object.entries(match).forEach(([k,v]) => { req = req.eq(k, v); });
    const { data: result, error } = await req.select();
    if (error) throw new Error(error.message);
    return result || [];
  },

  async delete(table, match, token) {
    let req = supabase.from(table).delete();
    Object.entries(match).forEach(([k,v]) => { req = req.eq(k, v); });
    const { error } = await req;
    if (error) throw new Error(error.message);
  },

  async upsert(table, data, onConflict, token) {
    const { data: result, error } = await supabase.from(table).upsert(data, { onConflict }).select();
    if (error) throw new Error(error.message);
    return result || [];
  },

  async rpc(fn, params, token) {
    const { data, error } = await supabase.rpc(fn, params);
    if (error) throw new Error(error.message);
    return data;
  },

  async updateUser(data, token) {
    const { data: result, error } = await supabase.auth.updateUser(data);
    if (error) throw new Error(error.message);
    return result;
  },

  // Auth
  async signUp(email, password) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error };
    return { user: data.user, access_token: data.session?.access_token, refresh_token: data.session?.refresh_token };
  },

  async signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error };
    return { user: data.user, access_token: data.session?.access_token, refresh_token: data.session?.refresh_token };
  },

  async refreshToken(refreshTok) {
    const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshTok });
    if (error) return { error };
    return { access_token: data.session?.access_token, refresh_token: data.session?.refresh_token };
  },

  async signOut(token) {
    await supabase.auth.signOut();
  },

  async getUser(token) {
    const { data, error } = await supabase.auth.getUser();
    if (error) return { error };
    return data.user;
  },
};

// ══════════════════════════════════════════════════════════════
// 전역 상태 Context
// ══════════════════════════════════════════════════════════════
const AppContext = createContext(null);
const useApp = () => useContext(AppContext);

// ── 카테고리 메타 ─────────────────────────────────────────────
const CATEGORIES = {
  "고정비":       { name:"고정비",     icon:"📌", color:"#6C8EBF" },
  "변동비":       { name:"변동비",     icon:"🔄", color:"#E8834A" },
  "수입":         { name:"수입",       icon:"💰", color:"#4CAF82" },
  "식비":         { name:"식비",       icon:"🍚", color:"#E8834A" },
  "교통":         { name:"교통",       icon:"🚌", color:"#E8834A" },
  "쇼핑":         { name:"쇼핑",       icon:"🛍️",color:"#E8834A" },
  "의료/건강":    { name:"의료/건강",  icon:"💊", color:"#E8834A" },
  "생활/마트":    { name:"생활/마트",  icon:"🏪", color:"#E8834A" },
  "문화/여가":    { name:"문화/여가",  icon:"🎬", color:"#E8834A" },
  "여행":         { name:"여행",       icon:"✈️", color:"#E8834A" },
  "기타":         { name:"기타",       icon:"📦", color:"#9CA3AF" },
  "월세/관리비":  { name:"월세/관리비",icon:"🏠", color:"#6C8EBF" },
  "보험":         { name:"보험",       icon:"🛡️", color:"#6C8EBF" },
  "구독서비스":   { name:"구독서비스", icon:"📱", color:"#6C8EBF" },
  "통신비":       { name:"통신비",     icon:"📡", color:"#6C8EBF" },
  "교육":         { name:"교육",       icon:"📚", color:"#6C8EBF" },
  "월급":         { name:"월급",       icon:"💴", color:"#4CAF82" },
  "부수입":       { name:"부수입",     icon:"📈", color:"#4CAF82" },
  "용돈":         { name:"용돈",       icon:"🎁", color:"#4CAF82" },
  "기타수입":     { name:"기타수입",   icon:"💡", color:"#4CAF82" },
};

const CAT_ICON_MAP = {
  식비:"🍚", 교통:"🚌", 쇼핑:"🛍️", "의료/건강":"💊", "생활/마트":"🏪",
  "문화/여가":"🎬", 여행:"✈️", "월세/관리비":"🏠", "구독서비스":"📱",
  통신비:"📡", 교육:"📚", 월급:"💴", 부수입:"📈", 용돈:"🎁", 기타수입:"💡", 기타:"📦",
};

// ── 초기 더미 거래 내역 ───────────────────────────────────────
const INIT_TRANSACTIONS = [];
const INIT_RECURRING = [];


// transactions의 category 값은 "식비","교통","월세","구독","생활/마트" 등 다양
// CATEGORIES 키와 name 양쪽으로 찾아서 반환. allCategories(DB)가 있으면 우선 매칭
function getCat(category, allCategories) {
  if (!category) return { name:category, icon:"📦", color:C.accent };
  // 0) DB 카테고리 매칭 (동적)
  if (allCategories?.length) {
    const found = allCategories.find(c=>c.name===category);
    if (found) return { name:found.name, icon:found.icon, color:found.color };
  }
  // 1) 직접 키 매칭
  if (CATEGORIES[category]) return CATEGORIES[category];
  // 2) name 필드 매칭
  const byName = Object.values(CATEGORIES).find(c=>c.name===category);
  if (byName) return byName;
  // 3) CAT_ICON_MAP 매칭
  const icon = CAT_ICON_MAP[category];
  if (icon) return { name:category, icon, color:"#E8834A" };
  return { name:category, icon:"📦", color:"#9CA3AF" };
}

// ── 유틸 ──────────────────────────────────────────────────────
const fmt     = (n) => (n||0).toLocaleString("ko-KR");
const fmtDate = (d) => { try { const [,m,day]=d.split("-"); return `${m}/${day}`; } catch { return d; } };
const uid     = () => "tx_" + Math.random().toString(36).slice(2,10);
// 날짜/월 문자열은 기기(한국) 시간 기준으로 만듭니다.
// toISOString()은 UTC라서 한국에서는 0~9시에 하루(월초엔 한 달) 전으로 계산되고,
// new Date(y, m, 1).toISOString()은 자정이 전날 15시(UTC)가 되어 달이 한 달 밀립니다.
const localDateStr  = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const localMonthStr = (d = new Date()) => localDateStr(d).slice(0,7);
const today   = () => localDateStr();

// 이번 달(YYYY-MM) 거래만 필터링. 묶음 항목은 children도 이번 달만 남기고, 합계/건수 재계산
const filterCurrentMonth = (transactions) => {
  const ym = localMonthStr();
  return transactions
    .map(tx => {
      if (tx.is_group) {
        const kids = (tx.children||[]).filter(c => c.date?.startsWith(ym));
        if (kids.length === 0) return null;
        return { ...tx, children: kids, amount: kids.reduce((s,c)=>s+c.amount,0), child_count: kids.length };
      }
      return tx.date?.startsWith(ym) ? tx : null;
    })
    .filter(Boolean);
};

// ── 색상 팔레트 ───────────────────────────────────────────────
const C = {
  bg:"#F5F6FA", surface:"#FFFFFF", surfaceHigh:"#F0F1F5", border:"#E2E4EC",
  accent:"#5B7FFF", accentSoft:"rgba(91,127,255,0.10)",
  income:"#2DA870", expense:"#E05C2A",
  text:"#1A1D27", textMuted:"#9196A8", textSub:"#5C6070",
  fixed:"#4B78C0", variable:"#E05C2A",
};

// ── 공통 컴포넌트 ─────────────────────────────────────────────
const Tag = ({ children, color }) => (
  <span style={{ fontSize:11, padding:"2px 8px", borderRadius:20, background:color+"22", color, fontWeight:600 }}>{children}</span>
);
const AmountText = ({ amount, type, size=16 }) => (
  <span style={{ fontSize:size, fontWeight:700, color:type==="income"?C.income:C.expense, fontFamily:"'DM Mono',monospace" }}>
    {fmt(amount)}원
  </span>
);

// ══════════════════════════════════════════════════════════════
// 전역 통계 계산 함수
// ══════════════════════════════════════════════════════════════
function calcSummary(transactions) {
  const flat = transactions.flatMap(t => t.is_group ? t.children : [t]);
  const income  = flat.filter(t=>t.type==="income" ).reduce((s,t)=>s+t.amount,0);
  const expense = flat.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0);
  return { income, expense, balance: income - expense };
}

function calcCategoryStats(transactions, allCategories) {
  const flat = transactions.flatMap(t => t.is_group ? t.children : [t]);
  const map = {};
  flat.filter(t=>t.type==="expense").forEach(t => {
    const cat  = getCat(t.category, allCategories);
    const key  = cat.name;
    if (!map[key]) map[key] = { category:key, icon:cat.icon, amount:0 };
    map[key].amount += t.amount;
  });
  const total = Object.values(map).reduce((s,c)=>s+c.amount,0)||1;
  return Object.values(map)
    .map(c=>({ ...c, ratio:Math.round((c.amount/total)*100) }))
    .sort((a,b)=>b.amount-a.amount);
}

// 올해(1월~현재월) 누적 기준 카테고리별 평균 지출 비중(%) — 이번달 비중과 비교용
function calcYearlyAvgCategoryRatio(transactions, allCategories, year) {
  const now = new Date();
  const curMonth = year === now.getFullYear() ? now.getMonth()+1 : 12;
  const flat = transactions.flatMap(t=>t.is_group?t.children:[t]).filter(t=>t.type==="expense");
  const yearItems = flat.filter(t=>{
    if (!t.date?.startsWith(String(year))) return false;
    const m = Number(t.date.slice(5,7));
    return m>=1 && m<=curMonth;
  });
  const total = yearItems.reduce((s,t)=>s+t.amount,0) || 1;
  const map = {};
  yearItems.forEach(t=>{
    const key = getCat(t.category, allCategories).name;
    map[key] = (map[key]||0) + t.amount;
  });
  const ratios = {};
  Object.entries(map).forEach(([k,v])=>{ ratios[k] = (v/total)*100; });
  return ratios;
}

function calcFixedVariable(transactions, allCategories) {
  const flat = transactions.flatMap(t => t.is_group ? t.children : [t]);
  const expenseItems = flat.filter(t=>t.type==="expense");
  const isFixed = (t) => {
    const cat = allCategories?.find(c=>c.name===t.category);
    return cat?.parentName === "고정비";
  };
  const fixed    = expenseItems.filter(isFixed).reduce((s,t)=>s+t.amount,0);
  const variable = expenseItems.reduce((s,t)=>s+t.amount,0) - fixed;
  return { fixed: Math.max(fixed,0), variable: Math.max(variable,0) };
}

// ══════════════════════════════════════════════════════════════
// AI 지출 분석 — 요약 숫자 계산(코드가 계산) + 결과 캐시
// ══════════════════════════════════════════════════════════════
const AI_EARLY_DAYS = 3; // 매월 이 날짜까지는 '월초'로 보고 이번 달 대신 지난달 분석을 보여줌
const pad2    = (n) => String(n).padStart(2,"0");
const localYmd = (d) => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const ymKey   = (y, m) => `${y}-${pad2(m)}`;

// 특정 달의 1일~maxDay일 지출을 카테고리별로 합산 (고정비/변동비 구분 포함)
function sumExpenseByCategory(flat, ym, maxDay, allCategories) {
  const cats = {};
  let total = 0, fixed = 0;
  flat.forEach(t => {
    if (!t.date || !t.date.startsWith(ym)) return;
    if (Number(t.date.slice(8,10)) > maxDay) return;
    const name = getCat(t.category, allCategories).name;
    cats[name] = (cats[name]||0) + t.amount;
    total += t.amount;
    const c = allCategories?.find(x => x.name === t.category);
    if (c?.parentName === "고정비") fixed += t.amount;
  });
  return { total, fixed, variable: total - fixed, cats };
}

function diffCategories(thisCats, prevCats) {
  const names = new Set([...Object.keys(thisCats), ...Object.keys(prevCats)]);
  return [...names].map(n => ({ name:n, amount:thisCats[n]||0, previous:prevCats[n]||0, diff:(thisCats[n]||0)-(prevCats[n]||0) }));
}

// mode "current": 이번 달 1일~오늘 vs 지난달 같은 기간 / mode "lastMonth": 지난달 전체 vs 그 전달 전체
// 반환: { payload: AI에게 보낼 요약 숫자, stats: 카드에 직접 표시할 숫자 }
function buildSpendingSummary(transactions, allCategories, budgets, now, mode) {
  const flat = transactions.flatMap(t => t.is_group ? (t.children||[]) : [t]).filter(t => t.type === "expense");
  const y = now.getFullYear(), m = now.getMonth()+1, d = now.getDate();
  const prev = new Date(y, m-2, 1);
  const py = prev.getFullYear(), pm = prev.getMonth()+1;
  const pdim = new Date(py, pm, 0).getDate();
  const pct = (a, b) => b > 0 ? Math.round((a-b)/b*100) : null;
  const asOf = localYmd(now);

  if (mode === "current") {
    const dim  = new Date(y, m, 0).getDate();
    const sameDay = Math.min(d, pdim);
    const cur  = sumExpenseByCategory(flat, ymKey(y,m),   d,       allCategories);
    const same = sumExpenseByCategory(flat, ymKey(py,pm), sameDay, allCategories);
    const full = sumExpenseByCategory(flat, ymKey(py,pm), 31,      allCategories);
    const projected = Math.round(cur.total / d * dim);
    const rows = diffCategories(cur.cats, same.cats);
    const budget = (budgets?.totalEnabled && budgets.total > 0)
      ? { total:budgets.total, usedPercent:Math.round(cur.total/budgets.total*100), projectedPercent:Math.round(projected/budgets.total*100) }
      : null;
    return {
      payload: {
        today: `${m}월 ${d}일`, daysElapsed: d, daysInMonth: dim,
        thisMonth:           { label:`${m}월 1~${d}일`,       total:cur.total,  fixed:cur.fixed,  variable:cur.variable },
        lastMonthSamePeriod: { label:`${pm}월 1~${sameDay}일`, total:same.total, fixed:same.fixed, variable:same.variable },
        lastMonthFull:       { label:`${pm}월 전체`,           total:full.total },
        hasComparison: same.total > 0,
        projectedMonthEnd: projected,
        topCategories: [...rows].sort((a,b)=>b.amount-a.amount).filter(r=>r.amount>0).slice(0,3)
          .map(r => ({ name:r.name, amount:r.amount, sharePercent:cur.total>0 ? Math.round(r.amount/cur.total*100) : 0 })),
        biggestChanges: rows.filter(r=>r.diff!==0).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff)).slice(0,5)
          .map(r => ({ name:r.name, thisMonth:r.amount, lastMonthSamePeriod:r.previous, diff:r.diff })),
        budget,
      },
      stats: { kind:"current", asOf, thisLabel:`${m}월 1~${d}일`, thisTotal:cur.total, prevLabel:`${pm}월 같은 기간`, prevTotal:same.total, changePercent:pct(cur.total, same.total), projected },
    };
  }

  // lastMonth
  const q  = new Date(y, m-3, 1);
  const qy = q.getFullYear(), qm = q.getMonth()+1;
  const a = sumExpenseByCategory(flat, ymKey(py,pm), 31, allCategories);
  const b = sumExpenseByCategory(flat, ymKey(qy,qm), 31, allCategories);
  const rows = diffCategories(a.cats, b.cats);
  return {
    payload: {
      month: `${pm}월`, total:a.total, fixed:a.fixed, variable:a.variable,
      previousMonth: { label:`${qm}월`, total:b.total },
      hasComparison: b.total > 0,
      topCategories: [...rows].sort((x,y2)=>y2.amount-x.amount).filter(r=>r.amount>0).slice(0,3)
        .map(r => ({ name:r.name, amount:r.amount, sharePercent:a.total>0 ? Math.round(r.amount/a.total*100) : 0 })),
      biggestChanges: rows.filter(r=>r.diff!==0).sort((x,y2)=>Math.abs(y2.diff)-Math.abs(x.diff)).slice(0,5)
        .map(r => ({ name:r.name, thisMonth:r.amount, previousMonth:r.previous, diff:r.diff })),
    },
    stats: { kind:"lastMonth", asOf, thisLabel:`${pm}월`, thisTotal:a.total, prevLabel:`${qm}월`, prevTotal:b.total, changePercent:pct(a.total, b.total), projected:null },
  };
}

// 하루 1회 자동 분석을 위한 기기 내 캐시 (가족/계정이 다르면 무시)
const AI_CACHE_KEY = "ai_analysis";
function readAiCache(fid) {
  try { const c = JSON.parse(localStorage.getItem(AI_CACHE_KEY) || "null"); return (c && c.fid === fid) ? c : null; }
  catch(e) { return null; }
}
function writeAiCache(fid, patch) {
  try { localStorage.setItem(AI_CACHE_KEY, JSON.stringify({ ...(readAiCache(fid) || {}), ...patch, fid })); }
  catch(e) { /* 용량 초과 등은 무시 */ }
}

// 같은 요청이 동시에 두 번 나가지 않도록 진행 중인 요청을 공유
const aiInflight = {};
function fetchSpendingAnalysis(mode, built, key) {
  if (aiInflight[key]) return aiInflight[key];
  const p = (async () => {
    const res = await fetch("/api/analyze-spending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, summary: built.payload }),
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch(e) { throw new Error(`응답 파싱 실패(${res.status})`); }
    if (!res.ok || !data.analysis) throw new Error(data.error || `HTTP ${res.status}`);
    return { ...data.analysis, stats: built.stats };
  })().finally(() => { delete aiInflight[key]; });
  aiInflight[key] = p;
  return p;
}

// 올해(1월~현재월) 월별 수입/지출 집계 → recharts AreaChart용 데이터
function calcYearlyTrend(transactions, year) {
  const now = new Date();
  const curMonth = year === now.getFullYear() ? now.getMonth()+1 : 12; // 올해면 현재월까지, 과거면 12월까지
  const flat = transactions.flatMap(t=>t.is_group?t.children:[t]);

  const result = [];
  for (let m=1; m<=curMonth; m++) {
    const ym = `${year}-${String(m).padStart(2,"0")}`;
    const items = flat.filter(t=>t.date?.startsWith(ym));
    const income  = items.filter(t=>t.type==="income" ).reduce((s,t)=>s+t.amount,0);
    const expense = items.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0);
    result.push({ month:`${m}월`, 수입:income, 지출:expense });
  }
  return result;
}

// 올해(1월~현재월) 월별 카테고리별 지출 집계 → recharts LineChart용 데이터
function calcCategoryTrend(transactions, allCategories, year) {
  const now = new Date();
  const curMonth = year === now.getFullYear() ? now.getMonth()+1 : 12;
  const flat = transactions.flatMap(t=>t.is_group?t.children:[t]).filter(t=>t.type==="expense");

  // 등장하는 모든 카테고리명 수집
  const catSet = new Set();
  flat.forEach(t => { if(t.date?.startsWith(String(year))) catSet.add(getCat(t.category, allCategories).name); });

  const result = [];
  for (let m=1; m<=curMonth; m++) {
    const ym = `${year}-${String(m).padStart(2,"0")}`;
    const items = flat.filter(t=>t.date?.startsWith(ym));
    const row = { month:`${m}월` };
    catSet.forEach(cat => {
      row[cat] = items.filter(t=>getCat(t.category, allCategories).name===cat).reduce((s,t)=>s+t.amount,0);
    });
    result.push(row);
  }
  return { data: result, categories: [...catSet] };
}

// 이번달 1일~현재까지(또는 말일까지) 일별 지출 집계 → BarChart용
function calcDailyExpense(transactions) {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth()+1;
  const lastDay = new Date(year, month, 0).getDate();
  const ym = `${year}-${String(month).padStart(2,"0")}`;
  const flat = transactions.flatMap(t=>t.is_group?t.children:[t]).filter(t=>t.type==="expense" && t.date?.startsWith(ym));

  const result = [];
  for (let d=1; d<=lastDay; d++) {
    const dateStr = `${ym}-${String(d).padStart(2,"0")}`;
    const amount = flat.filter(t=>t.date===dateStr).reduce((s,t)=>s+t.amount,0);
    const dow = new Date(year, month-1, d).getDay(); // 0=일, 6=토
    result.push({ day:String(d), amount, isWeekend: dow===0||dow===6 });
  }
  return result;
}

// ══════════════════════════════════════════════════════════════
// 홈 화면
// ══════════════════════════════════════════════════════════════
function HomeScreen() {
  const { transactions, recurring, budgets, profile, allCategories, dataReady } = useApp();
  const monthTx  = filterCurrentMonth(transactions);
  const summary  = calcSummary(monthTx);
  const catStats = calcCategoryStats(monthTx, allCategories);
  const { fixed, variable } = calcFixedVariable(monthTx, allCategories);
  const dailyExpense = calcDailyExpense(transactions);
  // 최근 3개월(이번달 제외) 평균 수입 계산
  const calcAvgIncome = () => {
    const now2 = new Date();
    const months = [];
    for (let i=1; i<=3; i++) {
      const d = new Date(now2.getFullYear(), now2.getMonth()-i, 1);
      months.push(localMonthStr(d));
    }
    const flat = transactions.flatMap(t=>t.is_group?t.children:[t]);
    const sums = months.map(ym => flat.filter(t=>t.type==="income" && t.date?.startsWith(ym)).reduce((s,t)=>s+t.amount,0));
    const validSums = sums.filter(s=>s>0);
    if (validSums.length===0) return summary.income; // 과거 데이터 없으면 이번달 수입으로 대체
    return Math.round(validSums.reduce((s,v)=>s+v,0) / validSums.length);
  };
  const avgIncome = calcAvgIncome();
  const savingsRate = avgIncome > 0 ? Math.round(((avgIncome-summary.expense)/avgIncome)*100) : 0;
  const [familyName, setFamilyName] = useState("우리집");

  useEffect(() => {
    if (!profile?.family_id) return;
    const tok = localStorage.getItem("sb_token");
    if (!tok) return;
    sb.select("families", `id=eq.${profile.family_id}`, tok)
      .then(data => { if (data?.length) setFamilyName(data[0].name); });
  }, [profile?.family_id]);

  // 고정비/변동비 드릴다운
  const [drillDown,    setDrillDown]    = useState(null); // null | "fixed" | "variable"
  // 카테고리 드릴다운
  const [catDrillDown, setCatDrillDown] = useState(null); // null | "식비" | "교통" 등
  const [bubbleDay,    setBubbleDay]    = useState(null); // null | 선택한 날짜(숫자)

  // ── AI 지출 분석 카드 (하루 1회 자동, 결과는 기기에 저장) ─────────
  const [aiState, setAiState] = useState(() => {
    try {
      const fid = profile?.family_id;
      const cache = fid ? readAiCache(fid) : null;
      if (!cache) return { status:"idle" };
      const n = new Date();
      const prevD = new Date(n.getFullYear(), n.getMonth()-1, 1);
      if (n.getDate() <= AI_EARLY_DAYS) {
        const hit = cache.last?.month === ymKey(prevD.getFullYear(), prevD.getMonth()+1) ? cache.last.result : null;
        if (hit) return { status:"done", kind:"lastMonth", reason:"early", result:hit };
      } else if (cache.current?.date === localYmd(n)) {
        return { status:"done", kind:"current", reason:null, result:cache.current.result };
      }
    } catch(e) {}
    return { status:"idle" };
  });

  useEffect(() => {
    if (!dataReady || !profile?.family_id) return;
    const fid = profile.family_id;
    const now = new Date();
    const todayStr = localYmd(now);
    const prevD = new Date(now.getFullYear(), now.getMonth()-1, 1);
    const prevKey = ymKey(prevD.getFullYear(), prevD.getMonth()+1);

    // 이번 달 분석이 가능한지 판단 — 월초이거나 이번 달 지출이 없으면 지난달 분석으로 대체
    const curBuilt = buildSpendingSummary(transactions, allCategories, budgets, now, "current");
    let plan = "current", reason = null;
    if (now.getDate() <= AI_EARLY_DAYS)        { plan = "lastMonth"; reason = "early"; }
    else if (curBuilt.stats.thisTotal <= 0)    { plan = "lastMonth"; reason = "empty"; }
    const built = plan === "current" ? curBuilt : buildSpendingSummary(transactions, allCategories, budgets, now, "lastMonth");

    // 보여줄 지출이 아예 없으면 카드를 숨김
    if (built.stats.thisTotal <= 0) { setAiState({ status:"hidden" }); return; }

    const periodKey = plan === "current" ? todayStr : prevKey;
    const cache = readAiCache(fid);
    const hit = plan === "current"
      ? (cache?.current?.date === todayStr ? cache.current.result : null)
      : (cache?.last?.month === prevKey ? cache.last.result : null);
    if (hit) { setAiState({ status:"done", kind:plan, reason, result:hit }); return; }

    // 직전에 실패했다면 30분 동안은 다시 호출하지 않음 (오류가 계속될 때 호출이 반복되는 것을 방지)
    const failed = cache?.fail;
    if (failed && failed.key === `${plan}:${periodKey}` && Date.now() - failed.at < 30*60*1000) {
      setAiState({ status:"hidden" }); return;
    }

    let cancelled = false;
    setAiState(s => (s.status === "done" && s.kind === plan) ? s : { status:"loading", kind:plan, reason });
    fetchSpendingAnalysis(plan, built, `${fid}:${plan}:${periodKey}`)
      .then(result => {
        writeAiCache(fid, plan === "current" ? { current:{ date:todayStr, result } } : { last:{ month:prevKey, result } });
        if (!cancelled) setAiState({ status:"done", kind:plan, reason, result });
      })
      .catch(e => {
        console.log("AI 지출 분석 실패:", e.message);
        writeAiCache(fid, { fail:{ key:`${plan}:${periodKey}`, at:Date.now() } });
        if (!cancelled) setAiState({ status:"hidden" });
      });
    return () => { cancelled = true; };
  }, [dataReady, profile?.family_id]);

  const flat = monthTx.flatMap(t=>t.is_group?t.children:[t]).filter(t=>t.type==="expense");
  const isFixedCat = (t) => {
    const cat = allCategories?.find(c=>c.name===t.category);
    return cat?.parentName === "고정비";
  };
  const fixedItems    = flat.filter(isFixedCat);
  const variableItems = flat.filter(t=>!isFixedCat(t));

  const drillItems  = drillDown==="fixed" ? fixedItems : variableItems;
  const drillLabel  = drillDown==="fixed" ? "고정비" : "변동비";
  const drillColor  = drillDown==="fixed" ? C.fixed : C.variable;
  const drillTotal  = drillDown==="fixed" ? fixed : variable;

  return (
    <div style={{ padding:"0 0 80px" }}>

      {/* 드릴다운 바텀시트 */}
      {drillDown && (
        <div style={{ position:"fixed", inset:0, zIndex:300, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}
          onClick={()=>setDrillDown(null)}>
          <div style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.35)" }} />
          <div onClick={e=>e.stopPropagation()}
            style={{ background:C.surface, borderRadius:"20px 20px 0 0", maxHeight:"75vh", display:"flex", flexDirection:"column",
              border:`1px solid ${C.border}`, position:"relative" }}>
            {/* 핸들 */}
            <div style={{ display:"flex", justifyContent:"center", padding:"12px 0 0" }}>
              <div style={{ width:36, height:4, borderRadius:2, background:C.border }} />
            </div>
            {/* 헤더 */}
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 20px 14px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <span style={{ fontSize:20 }}>{drillDown==="fixed"?"📌":"🔄"}</span>
                <div>
                  <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:0 }}>{drillLabel} 상세</p>
                  <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{drillItems.length}건</p>
                </div>
              </div>
              <div style={{ textAlign:"right" }}>
                <p style={{ color:drillColor, fontSize:18, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace" }}>
                  -{fmt(drillTotal)}원
                </p>
              </div>
            </div>
            {/* 구분선 */}
            <div style={{ height:1, background:C.border, margin:"0 20px" }} />
            {/* 목록 */}
            <div style={{ overflowY:"auto", flex:1 }}>
              {drillItems.length===0
                ? <p style={{ color:C.textMuted, fontSize:14, textAlign:"center", padding:"32px 0" }}>항목이 없어요</p>
                : drillItems.map((tx,i)=>{
                    const cat = getCat(tx.category, allCategories);
                    return (
                      <div key={tx.id||i} style={{ display:"flex", alignItems:"center", padding:"13px 20px",
                        borderBottom:`1px solid ${C.border}` }}>
                        <div style={{ width:36, height:36, borderRadius:10, background:(cat.color||C.accent)+"18",
                          display:"flex", alignItems:"center", justifyContent:"center", fontSize:17, marginRight:12, flexShrink:0 }}>
                          {cat.icon}
                        </div>
                        <div style={{ flex:1, minWidth:0 }}>
                          <p style={{ color:C.text, fontSize:14, fontWeight:500, margin:"0 0 2px",
                            overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{tx.memo}</p>
                          <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{fmtDate(tx.date)} · {cat.name}</p>
                        </div>
                        <span style={{ color:C.expense, fontSize:14, fontWeight:700,
                          fontFamily:"'DM Mono',monospace", flexShrink:0, marginLeft:8 }}>
                          -{fmt(tx.amount)}원
                        </span>
                      </div>
                    );
                  })
              }
              {/* 합계 행 */}
              {drillItems.length > 0 && (
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
                  padding:"14px 20px", background:C.surfaceHigh }}>
                  <span style={{ color:C.textMuted, fontSize:13 }}>합계</span>
                  <span style={{ color:drillColor, fontSize:15, fontWeight:800,
                    fontFamily:"'DM Mono',monospace" }}>-{fmt(drillTotal)}원</span>
                </div>
              )}
              <div style={{ height:32 }} />
            </div>
          </div>
        </div>
      )}

      <div style={{ padding:"16px 20px 0", marginBottom:14 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <h2 style={{ color:C.text, fontSize:22, margin:0, fontWeight:700 }}>{familyName} 가계부</h2>
          <div style={{ width:38, height:38, borderRadius:12, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>👨‍👩‍👧</div>
        </div>
      </div>

      {/* 메인 카드 — 지출금액 + 저축률 */}
      <div style={{ margin:"0 16px 16px", background:"linear-gradient(135deg,#EEF2FF,#E8EDFF)", borderRadius:18, padding:"18px 20px", border:`1px solid ${C.border}`, boxShadow:"0 2px 16px rgba(76,99,210,0.08)" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end" }}>
          <div>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px", letterSpacing:1, textTransform:"uppercase" }}>이번 달 지출</p>
            <p style={{ color:C.expense, fontSize:28, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace", letterSpacing:-1, lineHeight:1 }}>
              {fmt(summary.expense)}<span style={{ fontSize:14, fontWeight:400, color:C.textMuted, marginLeft:3 }}>원</span>
            </p>
          </div>
          <div style={{ textAlign:"right" }}>
            <div style={{ display:"flex", alignItems:"center", gap:4, justifyContent:"flex-end", marginBottom:2 }}>
              <span style={{ color: savingsRate<0?C.expense:savingsRate<20?"#E67E22":C.income, fontSize:18, fontWeight:800, fontFamily:"'DM Mono',monospace" }}>
                {savingsRate}%
              </span>
              {savingsRate<0 && <span style={{ background:C.expense, color:"#fff", fontSize:9, fontWeight:700, padding:"1px 6px", borderRadius:8 }}>적자</span>}
              {savingsRate>=0 && savingsRate<20 && <span style={{ background:"#E67E22", color:"#fff", fontSize:9, fontWeight:700, padding:"1px 6px", borderRadius:8 }}>주의</span>}
            </div>
            <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>저축률</p>
          </div>
        </div>
      </div>

      {/* 예산 진행바 (설정된 경우만) */}
      {budgets.totalEnabled && budgets.total > 0 && (() => {
        const budgetPct  = Math.round((summary.expense / budgets.total) * 100);
        const isWarn     = budgetPct >= 80 && budgetPct < 100;
        const isOver     = budgetPct >= 100;
        const barColor   = isOver ? C.expense : isWarn ? "#E67E22" : C.accent;
        return (
          <div style={{ margin:"0 16px 16px", background:C.surface, borderRadius:16, padding:"16px 18px", border:`1px solid ${isOver?C.expense:isWarn?"#E67E22":C.border}`, boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                <span style={{ fontSize:15 }}>💰</span>
                <span style={{ color:C.text, fontSize:13, fontWeight:600 }}>이달 예산</span>
                {isOver && <span style={{ background:C.expense, color:"#fff", fontSize:10, fontWeight:700, padding:"2px 7px", borderRadius:10 }}>초과</span>}
                {isWarn && <span style={{ background:"#E67E22", color:"#fff", fontSize:10, fontWeight:700, padding:"2px 7px", borderRadius:10 }}>주의</span>}
              </div>
              <span style={{ color:barColor, fontSize:12, fontWeight:700 }}>{budgetPct}%</span>
            </div>
            <div style={{ height:8, background:C.border, borderRadius:8, overflow:"hidden", marginBottom:8 }}>
              <div style={{ width:`${Math.min(budgetPct,100)}%`, height:"100%", borderRadius:8, background:barColor, transition:"width 0.5s" }} />
            </div>
            <div style={{ display:"flex", justifyContent:"space-between" }}>
              <span style={{ color:C.textMuted, fontSize:11 }}>사용 {fmt(summary.expense)}원</span>
              <span style={{ color:C.textMuted, fontSize:11 }}>한도 {fmt(budgets.total)}원</span>
            </div>
          </div>
        );
      })()}

      {/* AI 지출 분석 */}
      {(aiState.status === "loading" || aiState.status === "done") && (() => {
        const st = aiState;
        const r = st.result;
        const s = r?.stats;
        const pctText  = (p) => (p === null || p === undefined) ? "" : `${p > 0 ? "+" : ""}${p}%`;
        const pctColor = (p) => p > 0 ? C.expense : p < 0 ? C.income : C.textMuted;
        const num = { color:C.text, fontWeight:700, fontFamily:"'DM Mono',monospace" };
        return (
          <div style={{ margin:"0 16px 12px", background:C.surface, borderRadius:16, padding:"16px 18px", border:`1px solid ${C.border}`, boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
              <p style={{ color:C.text, fontSize:14, fontWeight:600, margin:0 }}>🤖 AI 지출 분석</p>
              {st.status === "done" && st.kind === "current" && s?.asOf && (
                <span style={{ color:C.textMuted, fontSize:10 }}>{Number(s.asOf.slice(5,7))}/{Number(s.asOf.slice(8,10))} 기준</span>
              )}
            </div>
            {st.status === "loading" ? (
              <p style={{ color:C.textMuted, fontSize:13, margin:0 }}>
                {st.kind === "lastMonth" ? "지난달 지출을 분석하고 있어요..." : "이번 달 지출을 분석하고 있어요..."}
              </p>
            ) : (
              <>
                {st.kind === "lastMonth" && (
                  <>
                    <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:"0 0 2px" }}>이번 달은 아직 분석 중이에요</p>
                    <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 12px", lineHeight:1.5 }}>
                      {st.reason === "empty" ? "이번 달 지출이 아직 없어요." : `월초라 쌓인 지출이 적어서 ${AI_EARLY_DAYS+1}일부터 분석해 드려요.`}
                    </p>
                    <div style={{ height:1, background:C.border, margin:"0 0 12px" }} />
                    <p style={{ color:C.accent, fontSize:12, fontWeight:700, margin:"0 0 8px" }}>📅 {s?.thisLabel}은 이랬어요</p>
                  </>
                )}
                {s && (
                  <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 8px", lineHeight:1.7 }}>
                    {s.thisLabel} <span style={num}>{fmt(s.thisTotal)}원</span>
                    {s.prevTotal > 0 && (
                      <> · {s.prevLabel} <span style={num}>{fmt(s.prevTotal)}원</span> <span style={{ color:pctColor(s.changePercent), fontWeight:700 }}>({pctText(s.changePercent)})</span></>
                    )}
                    {s.kind === "current" && s.projected > 0 && (
                      <> · 월말 예상 <span style={num}>{fmt(s.projected)}원</span></>
                    )}
                  </p>
                )}
                {r?.headline && <p style={{ color:C.text, fontSize:14, fontWeight:600, margin:"0 0 8px", lineHeight:1.5 }}>{r.headline}</p>}
                {(r?.points || []).map((pt, i) => (
                  <div key={i} style={{ display:"flex", gap:6, margin:"0 0 5px" }}>
                    <span style={{ color:C.accent, fontSize:12, lineHeight:"19px" }}>•</span>
                    <p style={{ color:C.textSub, fontSize:13, margin:0, lineHeight:1.5 }}>{pt}</p>
                  </div>
                ))}
                {r?.tip && (
                  <p style={{ color:C.accent, background:C.accentSoft, fontSize:12, fontWeight:600, margin:"10px 0 0", padding:"8px 10px", borderRadius:8, lineHeight:1.5 }}>💡 {r.tip}</p>
                )}
              </>
            )}
          </div>
        );
      })()}

      {/* 일별 지출 막대그래프 — 막대(날짜 칸)를 탭하면 요약 */}
      {(() => {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth()+1;
        const monthLabel = `${month}월`;
        const todayNum = now.getDate();
        const monthTotal = dailyExpense.reduce((s,d)=>s+d.amount,0);
        const avgDaily = Math.round(monthTotal / Math.max(todayNum,1));
        const dowLabels = ["일","월","화","수","목","금","토"];

        // 선택한 날짜 요약
        const sel = bubbleDay ? dailyExpense.find(d=>Number(d.day)===bubbleDay) : null;
        let sheet = null;
        if (sel) {
          const dateStr = `${year}-${String(month).padStart(2,"0")}-${String(sel.day).padStart(2,"0")}`;
          const dayItems = flat.filter(t=>t.date===dateStr);
          const dowText = dowLabels[new Date(year, month-1, Number(sel.day)).getDay()];
          const catMap = {};
          dayItems.forEach(t=>{
            const c = getCat(t.category, allCategories);
            catMap[c.name] = { icon:c.icon, amount:(catMap[c.name]?.amount||0)+t.amount };
          });
          const topCat = Object.entries(catMap).sort((a,b)=>b[1].amount-a[1].amount)[0];
          const pct = (avgDaily>0 && sel.amount>0) ? Math.round((sel.amount-avgDaily)/avgDaily*100) : null;
          sheet = (
            <div style={{ position:"fixed", inset:0, zIndex:300, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}
              onClick={()=>setBubbleDay(null)}>
              <div style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.35)" }} />
              <div onClick={e=>e.stopPropagation()}
                style={{ background:C.surface, borderRadius:"20px 20px 0 0", maxHeight:"75vh", display:"flex", flexDirection:"column", border:`1px solid ${C.border}`, position:"relative" }}>
                <div style={{ display:"flex", justifyContent:"center", padding:"12px 0 0" }}>
                  <div style={{ width:36, height:4, borderRadius:2, background:C.border }} />
                </div>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 20px 14px" }}>
                  <div>
                    <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:0 }}>{month}월 {Number(sel.day)}일 ({dowText})</p>
                    <p style={{ color:C.textMuted, fontSize:11, margin:"2px 0 0" }}>{dayItems.length}건</p>
                  </div>
                  <p style={{ color:sel.amount>0?C.expense:C.textMuted, fontSize:18, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace" }}>
                    {sel.amount>0 ? `-${fmt(sel.amount)}원` : "0원"}
                  </p>
                </div>
                {(pct!==null || topCat) && (
                  <div style={{ display:"flex", flexWrap:"wrap", gap:8, padding:"0 20px 14px" }}>
                    {pct!==null && (
                      <span style={{ background:pct>0?C.expense+"15":C.income+"15", color:pct>0?C.expense:C.income, fontSize:11, fontWeight:600, padding:"4px 10px", borderRadius:12 }}>
                        일평균 대비 {pct>0?"+":""}{pct}%
                      </span>
                    )}
                    {topCat && (
                      <span style={{ background:C.accentSoft, color:C.accent, fontSize:11, fontWeight:600, padding:"4px 10px", borderRadius:12 }}>
                        {topCat[1].icon} {topCat[0]} {fmt(topCat[1].amount)}원
                      </span>
                    )}
                  </div>
                )}
                <div style={{ height:1, background:C.border, margin:"0 20px" }} />
                <div style={{ overflowY:"auto", flex:1 }}>
                  {dayItems.length===0
                    ? <p style={{ color:C.textMuted, fontSize:14, textAlign:"center", padding:"32px 0" }}>지출이 없는 날이에요</p>
                    : dayItems.map((tx,i)=>{
                        const c = getCat(tx.category, allCategories);
                        return (
                          <div key={tx.id||i} style={{ display:"flex", alignItems:"center", padding:"13px 20px", borderBottom:`1px solid ${C.border}` }}>
                            <div style={{ width:34, height:34, borderRadius:10, background:(c.color||C.accent)+"18", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, marginRight:12, flexShrink:0 }}>{c.icon}</div>
                            <div style={{ flex:1, minWidth:0 }}>
                              <p style={{ color:C.text, fontSize:14, fontWeight:500, margin:"0 0 2px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{tx.memo}</p>
                              <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{c.name}</p>
                            </div>
                            <span style={{ color:C.expense, fontSize:14, fontWeight:700, fontFamily:"'DM Mono',monospace", flexShrink:0, marginLeft:8 }}>-{fmt(tx.amount)}원</span>
                          </div>
                        );
                      })
                  }
                  <div style={{ height:32 }} />
                </div>
              </div>
            </div>
          );
        }

        return (
          <>
            <div style={{ margin:"0 16px 12px", background:C.surface, borderRadius:16, padding:"18px", border:`1px solid ${C.border}`, boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:4 }}>
                <p style={{ color:C.text, fontSize:14, fontWeight:600, margin:0 }}>일별 지출</p>
                <span style={{ color:C.textMuted, fontSize:12 }}>{monthLabel}</span>
              </div>
              <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 12px" }}>
                일평균 <span style={{ color:C.text, fontWeight:700, fontFamily:"'DM Mono',monospace" }}>{fmt(avgDaily)}원</span>
              </p>
              <div style={{ width:"100%", height:130, touchAction:"none" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyExpense} margin={{ top:4, right:4, left:-28, bottom:0 }}
                    style={{ cursor:"pointer" }}
                    onClick={(st)=>{ const n = Number(st?.activeLabel); if (n && n <= todayNum) setBubbleDay(n); }}>
                    <XAxis dataKey="day" tick={{ fontSize:9, fill:C.textMuted }} axisLine={{stroke:C.border}} tickLine={false}
                      interval={Math.ceil(dailyExpense.length/8)}/>
                    <YAxis tick={{ fontSize:9, fill:C.textMuted }} axisLine={false} tickLine={false}
                      tickFormatter={(v)=> v>=10000 ? `${Math.round(v/10000)}만` : v}/>
                    <Tooltip formatter={(v)=>[`${fmt(v)}원`,"지출"]} labelFormatter={(d)=>`${monthLabel} ${d}일`}
                      contentStyle={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, fontSize:12 }}/>
                    <Bar dataKey="amount" radius={[3,3,0,0]}>
                      {dailyExpense.map((d,i)=>{
                        const isToday = Number(d.day)===todayNum;
                        const color = isToday ? C.accent : d.isWeekend ? "#E8834A" : "#7CC1E8";
                        return <Cell key={i} fill={color} fillOpacity={isToday ? 1 : 0.65}/>;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p style={{ color:C.textMuted, fontSize:10, margin:"6px 0 0", textAlign:"center" }}>막대를 탭하면 그날의 상세 내역</p>
            </div>
            {sheet}
          </>
        );
      })()}

      {/* 카테고리별 지출 */}
      {(() => {
        const now = new Date();
        const monthLabel = `${now.getMonth()+1}월`;
        return (
          <div style={{ margin:"0 16px", background:C.surface, borderRadius:16, padding:"18px", border:`1px solid ${C.border}`, boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
              <p style={{ color:C.text, fontSize:14, fontWeight:600, margin:0 }}>카테고리별 지출</p>
              <span style={{ color:C.textMuted, fontSize:12 }}>{monthLabel}</span>
            </div>
            {catStats.length===0
              ? <p style={{ color:C.textMuted, fontSize:13, textAlign:"center", margin:"16px 0" }}>아직 지출 내역이 없어요</p>
              : <>
                {/* 버블 차트 — 원 크기 = 지출액, 탭하면 카테고리 상세 */}
                {(() => {
                  const W = 340, H = 230, GAP = 3;
                  const PALETTE = ["#5B7FFF","#E8834A","#2FA97A","#9B59B6","#D9951A","#E05C8A","#2FA3B5","#6B7A99","#4A90D9","#B8693F","#4FA85A","#8E5CB0","#C48A2C","#5C6BC0"];
                  const maxAmt = catStats[0].amount || 1;
                  const totalAmt = catStats.reduce((s,c)=>s+c.amount,0);
                  // 큰 버블부터 중심에서 나선형으로 겹치지 않는 자리를 찾아 배치
                  const layout = (scale) => {
                    const placed = [];
                    for (let i=0; i<catStats.length; i++) {
                      const s = catStats[i];
                      const r = Math.max(13, (16 + 50*Math.sqrt(s.amount/maxAmt)) * scale);
                      let pos = null;
                      if (placed.length === 0) pos = { x:W/2, y:H/2 };
                      else {
                        for (let t=0; t<900 && !pos; t++) {
                          const ang = t*0.4;
                          const rad = 2 + t*0.7;
                          const x = W/2 + Math.cos(ang)*rad*1.35;
                          const y = H/2 + Math.sin(ang)*rad;
                          if (x-r < 0 || x+r > W || y-r < 0 || y+r > H) continue;
                          if (placed.every(p => Math.hypot(p.x-x, p.y-y) >= p.r + r + GAP)) pos = { x, y };
                        }
                      }
                      if (!pos) return null;
                      placed.push({ ...s, i, r, ...pos });
                    }
                    return placed;
                  };
                  let scale = 1;
                  let bubbles = layout(scale);
                  while (!bubbles && scale > 0.3) { scale *= 0.9; bubbles = layout(scale); }
                  if (!bubbles) bubbles = [];
                  return (
                    <div style={{ marginBottom:16 }}>
                      <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>
                        총 지출 <span style={{ color:C.text, fontWeight:700, fontFamily:"'DM Mono',monospace" }}>{fmt(totalAmt)}원</span>
                      </p>
                      <svg viewBox={`0 0 ${W} ${H}`} style={{ width:"100%", height:"auto", display:"block" }}>
                        {bubbles.map(b=>{
                          const cat = getCat(b.category, allCategories);
                          const color = PALETTE[b.i % PALETTE.length];
                          const fs = Math.min(11, (b.r*1.75)/Math.max(b.category.length,2));
                          const showName = b.r >= 24 && fs >= 8;
                          const showPct  = showName && b.r >= 36;
                          const showIcon = b.r >= 17;
                          const txt = { textAnchor:"middle", fill:"#fff", stroke:"rgba(0,0,0,0.25)", strokeWidth:2, paintOrder:"stroke", pointerEvents:"none" };
                          return (
                            <g key={b.category} onClick={()=>setCatDrillDown(b.category)} style={{ cursor:"pointer" }}>
                              <circle cx={b.x} cy={b.y} r={b.r} fill={color} fillOpacity={0.88} />
                              {showIcon && (
                                <text x={b.x} y={showName ? b.y - b.r*0.08 : b.y + b.r*0.22}
                                  fontSize={Math.min(24, b.r*0.55)} textAnchor="middle" style={{ pointerEvents:"none" }}>{cat.icon}</text>
                              )}
                              {showName && <text x={b.x} y={b.y + b.r*0.42} fontSize={fs} fontWeight={700} {...txt}>{b.category}</text>}
                              {showPct && <text x={b.x} y={b.y + b.r*0.42 + 11} fontSize={9} fontWeight={600} {...txt}>{b.ratio}%</text>}
                            </g>
                          );
                        })}
                      </svg>
                      <p style={{ color:C.textMuted, fontSize:10, margin:"4px 0 0", textAlign:"center" }}>원이 클수록 지출이 많아요 · 탭하면 상세 내역</p>
                    </div>
                  );
                })()}

                {/* 카테고리별 상세 (기존 리스트) */}
                {catStats.slice(0,5).map(s=>{
                const cat = getCat(s.category, allCategories);
                return (
                  <div key={s.category} onClick={()=>setCatDrillDown(s.category)}
                    style={{ marginBottom:12, cursor:"pointer", transition:"opacity 0.15s" }}
                    onMouseDown={e=>e.currentTarget.style.opacity="0.6"}
                    onMouseUp={e=>e.currentTarget.style.opacity="1"}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:5 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                        <div style={{ width:28, height:28, borderRadius:8, background:(cat.color||C.accent)+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, flexShrink:0 }}>
                          {cat.icon}
                        </div>
                        <span style={{ color:C.textSub, fontSize:13 }}>{s.category}</span>
                      </div>
                      <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                        <span style={{ color:C.text, fontSize:13, fontWeight:600, fontFamily:"'DM Mono',monospace" }}>{fmt(s.amount)}원</span>
                        <span style={{ color:C.textMuted, fontSize:12 }}>›</span>
                      </div>
                    </div>
                    <div style={{ height:5, background:C.border, borderRadius:4, overflow:"hidden" }}>
                      <div style={{ width:`${s.ratio}%`, height:"100%", borderRadius:4, background:cat.color||C.accent, opacity:0.7, transition:"width 0.4s" }} />
                    </div>
                  </div>
                );
                })}
              </>
            }
          </div>
        );
      })()}

      {/* 고정비 / 변동비 — 클릭하면 드릴다운 */}
      <div style={{ margin:"0 16px 16px", display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
        {[
          { label:"변동비", amount:variable, color:C.variable, icon:"🔄", key:"variable", count:variableItems.length },
          { label:"고정비", amount:fixed,    color:C.fixed,    icon:"📌", key:"fixed",    count:fixedItems.length },
        ].map(item=>(
          <div key={item.label} onClick={()=>setDrillDown(item.key)}
            style={{ background:C.surface, borderRadius:16, padding:"16px", border:`1px solid ${C.border}`,
              cursor:"pointer", transition:"all 0.15s",
              boxShadow: drillDown===item.key ? `0 0 0 2px ${item.color}` : "0 1px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                <span style={{ fontSize:16 }}>{item.icon}</span>
                <span style={{ color:C.textMuted, fontSize:12 }}>{item.label}</span>
              </div>
              <span style={{ color:C.textMuted, fontSize:11 }}>›</span>
            </div>
            <p style={{ color:item.color, fontSize:18, fontWeight:700, margin:0, fontFamily:"'DM Mono',monospace" }}>{fmt(item.amount)}</p>
            <p style={{ color:C.textMuted, fontSize:11, margin:"2px 0 0" }}>원 · {item.count}건</p>
          </div>
        ))}
      </div>

      {/* 카테고리 드릴다운 바텀시트 */}
      {catDrillDown && (() => {
        const now = new Date();
        const monthLabel = `${now.getMonth()+1}월`;
        const cat = getCat(catDrillDown, allCategories);
        const catItems = monthTx
          .flatMap(t => t.is_group ? t.children : [t])
          .filter(t => t.type==="expense" && t.category===catDrillDown);
        const total = catItems.reduce((s,t)=>s+t.amount, 0);
        return (
          <div style={{ position:"fixed", inset:0, zIndex:300, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}
            onClick={()=>setCatDrillDown(null)}>
            <div style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.35)" }} />
            <div onClick={e=>e.stopPropagation()}
              style={{ background:C.surface, borderRadius:"20px 20px 0 0", maxHeight:"75vh", display:"flex", flexDirection:"column", border:`1px solid ${C.border}`, position:"relative" }}>
              {/* 핸들 */}
              <div style={{ display:"flex", justifyContent:"center", padding:"12px 0 0" }}>
                <div style={{ width:36, height:4, borderRadius:2, background:C.border }} />
              </div>
              {/* 헤더 */}
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 20px 14px" }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <div style={{ width:38, height:38, borderRadius:11, background:(cat.color||C.accent)+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:20 }}>
                    {cat.icon}
                  </div>
                  <div>
                    <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:0 }}>{catDrillDown}</p>
                    <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{monthLabel} · {catItems.length}건</p>
                  </div>
                </div>
                <p style={{ color:C.expense, fontSize:18, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace" }}>
                  -{fmt(total)}원
                </p>
              </div>
              <div style={{ height:1, background:C.border, margin:"0 20px" }} />
              {/* 목록 */}
              <div style={{ overflowY:"auto", flex:1 }}>
                {catItems.length===0
                  ? <p style={{ color:C.textMuted, fontSize:14, textAlign:"center", padding:"32px 0" }}>항목이 없어요</p>
                  : catItems.map((tx,i)=>(
                    <div key={tx.id||i} style={{ display:"flex", alignItems:"center", padding:"13px 20px", borderBottom:`1px solid ${C.border}` }}>
                      <div style={{ flex:1, minWidth:0 }}>
                        <p style={{ color:C.text, fontSize:14, fontWeight:500, margin:"0 0 2px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{tx.memo}</p>
                        <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{fmtDate(tx.date)}</p>
                      </div>
                      <span style={{ color:C.expense, fontSize:14, fontWeight:700, fontFamily:"'DM Mono',monospace", flexShrink:0, marginLeft:8 }}>
                        -{fmt(tx.amount)}원
                      </span>
                    </div>
                  ))
                }
                {catItems.length > 0 && (
                  <div style={{ display:"flex", justifyContent:"space-between", padding:"14px 20px", background:C.surfaceHigh }}>
                    <span style={{ color:C.textMuted, fontSize:13 }}>합계</span>
                    <span style={{ color:cat.color||C.expense, fontSize:15, fontWeight:800, fontFamily:"'DM Mono',monospace" }}>-{fmt(total)}원</span>
                  </div>
                )}
                <div style={{ height:32 }} />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// 거래 수정 폼 — TransactionsScreen 밖에 정의해서 리렌더 시 포커스 유지
// ══════════════════════════════════════════════════════════════
function TxEditForm({ tx, isChild=false, parentId=null, onSave, onDelete, onCancel }) {
  const { allCategories } = useApp();
  const [form, setForm] = useState({
    amount: tx.amount, memo: tx.memo, date: tx.date, category: tx.category
  });
  return (
    <div style={{ background:C.accentSoft, borderRadius:12, padding:"12px", border:`1px solid ${C.accent}44` }}>
      <div style={{ display:"grid", gridTemplateColumns:"1fr minmax(132px,1.1fr)", gap:8, marginBottom:8, overflow:"hidden" }}>
        <div>
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>금액</p>
          <input type="text" value={fmt(Number(form.amount))} onChange={e=>setForm(f=>({...f,amount:e.target.value.replace(/,/g,"")}))}
            style={{ width:"100%", minWidth:0, height:38, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"0 10px", color:C.text, fontSize:14, fontFamily:"'DM Mono',monospace", boxSizing:"border-box" }} />
        </div>
        <div>
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>날짜</p>
          <input type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))}
            style={{ width:"100%", minWidth:0, height:38, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"0 8px", color:C.text, fontSize:13, boxSizing:"border-box", overflow:"hidden" }} />
        </div>
      </div>
      <div style={{ marginBottom:10 }}>
        <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>사용처</p>
        <input type="text" value={form.memo} onChange={e=>setForm(f=>({...f,memo:e.target.value}))}
          style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
      </div>
      <div style={{ marginBottom:10 }}>
        <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>카테고리</p>
        <select value={form.category} onChange={e=>setForm(f=>({...f,category:e.target.value}))}
          style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.text, fontSize:14, boxSizing:"border-box" }}>
          {allCategories.filter(c=>c.type===(tx.type||"expense")).map(c=>(
            <option key={c.id} value={c.name}>{c.icon} {c.name}</option>
          ))}
        </select>
      </div>
      <div style={{ display:"flex", gap:8, justifyContent:"space-between" }}>
        <button onClick={()=>onDelete(tx.id, isChild, parentId, tx.memo)}
          style={{ padding:"7px 12px", borderRadius:8, border:`1px solid ${C.expense}44`, background:"transparent", color:C.expense, fontSize:11, cursor:"pointer" }}>삭제</button>
        <div style={{ display:"flex", gap:8 }}>
          <button onClick={onCancel} style={{ padding:"7px 14px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>취소</button>
          <button onClick={()=>onSave(tx.id, isChild, parentId, form)} style={{ padding:"7px 14px", borderRadius:8, border:"none", background:C.accent, color:"#fff", fontSize:13, fontWeight:600, cursor:"pointer" }}>저장</button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// 묶음 항목 이름 수정 / 삭제 줄 — 묶음을 펼치면 맨 위에 표시
// (TransactionsScreen 밖에 정의해서 입력 중에도 포커스가 유지됨)
// ══════════════════════════════════════════════════════════════
function GroupActionBar({ group, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.memo || "");
  const canSave = name.trim().length > 0;
  const save = () => { if (!canSave) return; onRename(group.id, name.trim()); setEditing(false); };

  if (editing) {
    return (
      <div style={{ display:"flex", gap:8, alignItems:"center", padding:"10px 16px", background:C.accentSoft, borderBottom:`1px solid ${C.border}` }}>
        <input value={name} autoFocus onChange={e=>setName(e.target.value)}
          onKeyDown={e=>{ if (e.key==="Enter") save(); if (e.key==="Escape") setEditing(false); }}
          placeholder="묶음 이름"
          style={{ flex:1, minWidth:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
        <button onClick={()=>setEditing(false)}
          style={{ flexShrink:0, padding:"8px 12px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, cursor:"pointer" }}>취소</button>
        <button onClick={save} disabled={!canSave}
          style={{ flexShrink:0, padding:"8px 14px", borderRadius:8, border:"none", background:canSave?C.accent:C.border, color:"#fff", fontSize:12, fontWeight:700, cursor:canSave?"pointer":"default" }}>저장</button>
      </div>
    );
  }
  return (
    <div style={{ display:"flex", gap:8, padding:"10px 16px", borderBottom:`1px solid ${C.border}` }}>
      <button onClick={()=>{ setName(group.memo || ""); setEditing(true); }}
        style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${C.border}`, background:C.surface, color:C.textSub, fontSize:12, fontWeight:600, cursor:"pointer" }}>✏️ 이름 수정</button>
      <button onClick={()=>onDelete(group)}
        style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${C.expense}44`, background:C.surface, color:C.expense, fontSize:12, fontWeight:600, cursor:"pointer" }}>🗑️ 묶음 삭제</button>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// 거래 내역 화면
// ══════════════════════════════════════════════════════════════
function TransactionsScreen() {
  const { transactions, setTransactions, allCategories, highlightIds } = useApp();
  const [expandedId,   setExpandedId]   = useState(null);
  const [editingId,    setEditingId]    = useState(null);
  const [typeFilter,   setTypeFilter]   = useState("전체");
  const [showSearch,   setShowSearch]   = useState(false);
  const [searchText,   setSearchText]   = useState("");
  const [minAmount,    setMinAmount]    = useState("");
  const [maxAmount,    setMaxAmount]    = useState("");
  const [catFilter,    setCatFilter]    = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [addingChildId, setAddingChildId] = useState(null);
  const [addChildForm,  setAddChildForm]  = useState({ memo:"", amount:"", category:"" });

  const now = new Date();
  const thisYear = now.getFullYear();
  const thisYM = localMonthStr(now); // 이번달 YYYY-MM

  // 데이터 있는 연도 목록 (최신순)
  const availableYears = [...new Set(
    transactions.map(t => t.date?.slice(0,4)).filter(Boolean)
  )].sort((a,b)=>b-a).map(Number);
  if (!availableYears.includes(thisYear)) availableYears.unshift(thisYear);

  const [selectedYear, setSelectedYear] = useState(thisYear);
  const [expandedMonths, setExpandedMonths] = useState(new Set([thisYM])); // 이번달 기본 펼침

  const toggleMonth = (ym) => setExpandedMonths(prev => {
    const next = new Set(prev);
    if (next.has(ym)) next.delete(ym);
    else next.add(ym);
    return next;
  });

  // 연도 필터 적용
  const yearFiltered = transactions.filter(t => t.date?.startsWith(String(selectedYear)));
  const summary = calcSummary(yearFiltered);
  const CAT_OPTIONS = [...new Set(yearFiltered.flatMap(t=>t.is_group?[t.category,...t.children.map(c=>c.category)]:[t.category]))];
  const activeFilterCount = [searchText,minAmount,maxAmount,catFilter].filter(Boolean).length;

  const saveChildAdd = async (parentId, parentDate) => {
    if (!addChildForm.memo.trim() || !addChildForm.amount) return;
    const newChild = {
      id: uid(), memo: addChildForm.memo.trim(),
      amount: Number(addChildForm.amount),
      category: addChildForm.category || allCategories.find(c=>c.type==="expense")?.name || "기타지출",
      date: parentDate, type: "expense",
    };
    setTransactions(prev => prev.map(tx => {
      if (tx.id !== parentId) return tx;
      const kids = [...tx.children, newChild];
      return { ...tx, children: kids, amount: kids.reduce((s,c)=>s+c.amount,0), child_count: kids.length };
    }));
    // DB 저장
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      try {
        const profile = await sb.select("profiles", `id=eq.${(await sb.getUser(tok))?.id}`, tok);
        const fid = profile?.[0]?.family_id;
        if (fid) {
          await sb.insert("transactions", {
            family_id: fid, user_id: profile[0].id, parent_id: parentId,
            type: "expense", amount: newChild.amount,
            memo: newChild.memo, date: newChild.date,
            category: newChild.category, is_group: false,
          }, tok);
          // 부모 합계 업데이트
          const updatedParent = transactions.find(t => t.id === parentId);
          if (updatedParent) {
            const newTotal = updatedParent.children.reduce((s,c)=>s+c.amount,0) + newChild.amount;
            await sb.update("transactions", { amount: newTotal }, { id: parentId }, tok);
          }
        }
      } catch(e) { console.log("묶음 항목 추가 DB 실패:", e.message); }
    }
    setAddingChildId(null);
    setAddChildForm({ memo:"", amount:"", category:"" });
  };

  const saveEdit = (id, isChild, parentId, formData) => {
    setTransactions(prev=>prev.map(tx=>{
      if (isChild && tx.id===parentId) {
        const kids = tx.children.map(c=>c.id===id?{...c,...formData,amount:Number(formData.amount)}:c);
        return {...tx, amount:kids.reduce((s,c)=>s+c.amount,0), children:kids};
      }
      if (tx.id===id) return {...tx,...formData,amount:Number(formData.amount)};
      return tx;
    }));
    setEditingId(null);

    // DB도 업데이트
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      sb.update("transactions", {
        amount: Number(formData.amount), memo: formData.memo,
        date: formData.date, category: formData.category,
      }, { id }, tok).catch(e=>console.log("거래 수정 DB 반영 실패:", e.message));
    }
  };

  const requestDelete = (id, isChild, parentId, memo) => setDeleteTarget({ id, isChild, parentId, memo });

  // 묶음 이름 수정 — 화면에 먼저 반영하고 DB에도 저장
  const renameGroup = (id, newName) => {
    const name = (newName || "").trim();
    if (!name) return;
    setTransactions(prev => prev.map(tx => tx.id === id ? { ...tx, memo: name } : tx));
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      sb.update("transactions", { memo: name }, { id }, tok).catch(e=>console.log("묶음 이름 수정 DB 반영 실패:", e.message));
    }
  };

  // 묶음 삭제 요청 — 하위 항목 건수를 확인창에 같이 보여줌
  const requestGroupDelete = (group) => setDeleteTarget({
    id: group.id, isChild:false, parentId:null, memo: group.memo,
    isGroup:true, childCount:(group.children || []).length,
  });

  const execDelete = () => {
    const { id, isChild, parentId, isGroup } = deleteTarget;
    setTransactions(prev=>{
      if (isChild) return prev.map(tx=>{
        if (tx.id!==parentId) return tx;
        const kids = tx.children.filter(c=>c.id!==id);
        return kids.length===0 ? null : {...tx, amount:kids.reduce((s,c)=>s+c.amount,0), child_count:kids.length, children:kids};
      }).filter(Boolean);
      return prev.filter(tx=>tx.id!==id);
    });
    setEditingId(null); setDeleteTarget(null);
    if (isGroup) setExpandedId(null);

    // DB에서도 삭제
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      if (isGroup) {
        // 묶음: 하위 항목 행을 먼저 지운 뒤 부모 행을 삭제 (하위 행이 DB에 남지 않도록)
        sb.delete("transactions", { parent_id: id }, tok)
          .then(() => sb.delete("transactions", { id }, tok))
          .catch(e=>console.log("묶음 삭제 DB 반영 실패:", e.message));
      } else {
        sb.delete("transactions", { id }, tok).catch(e=>console.log("거래 삭제 DB 반영 실패:", e.message));
      }
    }
  };

  const filtered = yearFiltered.filter(tx=>{
    if (typeFilter==="지출" && tx.type!=="expense") return false;
    if (typeFilter==="수입" && tx.type!=="income")  return false;
    const catName = CATEGORIES[tx.category]?.name||"";
    if (searchText && !tx.memo.includes(searchText) && !catName.includes(searchText)) return false;
    if (minAmount && tx.amount < Number(minAmount)) return false;
    if (maxAmount && tx.amount > Number(maxAmount)) return false;
    if (catFilter && tx.category!==catFilter) return false;
    return true;
  });

  const TxRow = ({ tx, isChild=false, parentId=null }) => {
    const cat      = getCat(tx.category, allCategories);
    const isEditing = editingId===tx.id;
    const isOpen    = expandedId===tx.id;
    const isHighlighted = highlightIds?.has(tx.id);
    return (
      <>
        <div onClick={()=>{ if(isEditing) setEditingId(null); }}
          style={{ display:"flex", alignItems:"center", padding:isChild?"10px 12px 10px 28px":"14px 16px",
            borderBottom:isEditing?"none":`1px solid ${C.border}`,
            background:isEditing?C.accentSoft:isHighlighted?"#FFF8E7":isChild?C.surfaceHigh:"transparent",
            cursor:isEditing?"pointer":"default", transition:"background 0.5s" }}>
          <div style={{ width:36, height:36, borderRadius:10, background:(cat.color||C.accent)+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:isChild?14:18, marginRight:12, flexShrink:0 }}>
            {cat.icon||"💳"}
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <p style={{ color:C.text, fontSize:isChild?13:14, fontWeight:500, margin:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", flex:1, minWidth:0 }}>{tx.memo}</p>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:5, marginTop:2 }}>
              <span style={{ color:C.textMuted, fontSize:11 }}>{fmtDate(tx.date)} · {cat.name||tx.category}</span>
              {tx.is_group && <Tag color={C.accent}>{tx.child_count}건</Tag>}
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8, flexShrink:0 }}>
            <AmountText amount={tx.amount} type={tx.type||"expense"} size={isChild?13:15} />
            {!tx.is_group && (
              <button onClick={e=>{e.stopPropagation(); isEditing?setEditingId(null):setEditingId(tx.id);}}
                style={{ padding:"5px 12px", borderRadius:7, border:`1px solid ${isEditing?C.accent:C.border}`, background:isEditing?C.accentSoft:"transparent", color:isEditing?C.accent:C.textMuted, fontSize:11, cursor:"pointer" }}>
                {isEditing?"닫기":"수정"}
              </button>
            )}
            {tx.is_group && (
              <button onClick={e=>{e.stopPropagation(); setExpandedId(isOpen?null:tx.id);}}
                style={{ padding:"5px 12px", borderRadius:7, border:`1px solid ${isOpen?C.accent:C.border}`, background:isOpen?C.accentSoft:"transparent", color:isOpen?C.accent:C.textMuted, fontSize:11, fontWeight:600, cursor:"pointer", display:"flex", alignItems:"center", gap:2 }}>
                <span style={{ display:"inline-block", transition:"transform 0.2s", transform:isOpen?"rotate(90deg)":"rotate(0deg)", fontSize:14 }}>›</span>
                <span style={{ fontSize:10 }}>{isOpen?"접기":"열기"}</span>
              </button>
            )}
          </div>
        </div>
        {isEditing && (
          <div style={{ padding:"0 16px 12px", background:C.accentSoft, borderBottom:`1px solid ${C.border}` }}>
            <TxEditForm tx={tx} isChild={isChild} parentId={parentId}
              onSave={saveEdit} onDelete={requestDelete} onCancel={()=>setEditingId(null)} />
          </div>
        )}
      </>
    );
  };

  return (
    <div style={{ paddingBottom:110 }}>
      {/* 삭제 확인 모달 */}
      {deleteTarget && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:300, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 24px" }}>
          <div style={{ background:C.surface, borderRadius:20, padding:"24px", width:"100%", maxWidth:380, border:`1px solid ${C.border}` }}>
            <div style={{ textAlign:"center", marginBottom:20 }}>
              <div style={{ fontSize:40, marginBottom:12 }}>🗑️</div>
              <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 8px" }}>정말 삭제할까요?</p>
              <p style={{ color:C.textMuted, fontSize:13, margin:0 }}>
                <span style={{ color:C.text, fontWeight:600 }}>"{deleteTarget.memo}"</span> 항목이<br/>영구적으로 삭제됩니다
              </p>
              {deleteTarget.isGroup && (
                <p style={{ color:C.expense, fontSize:13, fontWeight:600, margin:"10px 0 0" }}>하위 {deleteTarget.childCount}건도 함께 삭제돼요</p>
              )}
            </div>
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setDeleteTarget(null)} style={{ flex:1, padding:"13px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontWeight:600 }}>취소</button>
              <button onClick={execDelete} style={{ flex:1, padding:"13px", borderRadius:12, border:"none", background:C.expense, color:"#fff", fontSize:14, cursor:"pointer", fontWeight:700 }}>삭제</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ padding:"28px 20px 12px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            <h2 style={{ color:C.text, fontSize:20, margin:0, fontWeight:700 }}>거래 내역</h2>
            <select value={selectedYear} onChange={e=>setSelectedYear(Number(e.target.value))}
              style={{ background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"4px 8px", color:C.accent, fontSize:13, fontWeight:600, cursor:"pointer" }}>
              {availableYears.map(y=><option key={y} value={y}>{y}년</option>)}
            </select>
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <button onClick={()=>setShowSearch(s=>!s)}
              style={{ padding:"8px 14px", borderRadius:10, border:`1px solid ${showSearch||activeFilterCount>0?C.accent:C.border}`, background:showSearch||activeFilterCount>0?C.accentSoft:"transparent", color:showSearch||activeFilterCount>0?C.accent:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer", display:"flex", alignItems:"center", gap:5 }}>
              🔍{activeFilterCount>0&&<span style={{ background:C.accent, color:"#fff", borderRadius:"50%", width:16, height:16, fontSize:10, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:700 }}>{activeFilterCount}</span>}
            </button>
          </div>
        </div>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <div style={{ display:"flex", gap:6 }}>
            {["전체","지출","수입"].map(f=>(
              <button key={f} onClick={()=>setTypeFilter(f)}
                style={{ padding:"6px 14px", borderRadius:20, border:`1px solid ${typeFilter===f?C.accent:C.border}`, background:typeFilter===f?C.accentSoft:"transparent", color:typeFilter===f?C.accent:C.textMuted, fontSize:12, cursor:"pointer" }}>{f}</button>
            ))}
          </div>
          <div style={{ display:"flex", gap:6 }}>
            <button onClick={()=>{ const all=new Set(filtered.map(t=>t.date?.slice(0,7))); setExpandedMonths(all); }}
              style={{ padding:"5px 10px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:11, cursor:"pointer" }}>펼치기</button>
            <button onClick={()=>setExpandedMonths(new Set())}
              style={{ padding:"5px 10px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:11, cursor:"pointer" }}>접기</button>
          </div>
        </div>
      </div>


      {/* 검색 패널 */}
      {showSearch && (
        <div style={{ margin:"0 16px 14px", background:C.surface, borderRadius:14, padding:"16px", border:`1px solid ${C.accent}44` }}>
          <p style={{ color:C.accent, fontSize:11, fontWeight:600, margin:"0 0 12px" }}>🔍 검색 & 필터</p>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>메모 / 카테고리 검색</p>
            <input type="text" value={searchText} onChange={e=>setSearchText(e.target.value)} placeholder="예) 마트, 스타벅스, 식비..."
              style={{ width:"100%", background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:13, boxSizing:"border-box" }} />
          </div>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 6px" }}>카테고리</p>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
              <button onClick={()=>setCatFilter("")}
                style={{ padding:"4px 10px", borderRadius:20, border:`1px solid ${catFilter===""?C.accent:C.border}`, background:catFilter===""?C.accentSoft:"transparent", color:catFilter===""?C.accent:C.textMuted, fontSize:11, cursor:"pointer" }}>전체</button>
              {CAT_OPTIONS.map(c=>{ const info=CATEGORIES[c]||{}; return (
                <button key={c} onClick={()=>setCatFilter(catFilter===c?"":c)}
                  style={{ padding:"4px 10px", borderRadius:20, border:`1px solid ${catFilter===c?C.accent:C.border}`, background:catFilter===c?C.accentSoft:"transparent", color:catFilter===c?C.accent:C.textMuted, fontSize:11, cursor:"pointer" }}>
                  {info.icon} {info.name||c}
                </button>
              );})}
            </div>
          </div>
          <div style={{ marginBottom:12 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 6px" }}>금액 범위</p>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <input type="number" value={minAmount} onChange={e=>setMinAmount(e.target.value)} placeholder="최솟값"
                style={{ flex:1, minWidth:0, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 8px", color:C.text, fontSize:13, boxSizing:"border-box", fontFamily:"'DM Mono',monospace" }} />
              <span style={{ color:C.textMuted, fontSize:12, flexShrink:0 }}>~</span>
              <input type="number" value={maxAmount} onChange={e=>setMaxAmount(e.target.value)} placeholder="최댓값"
                style={{ flex:1, minWidth:0, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 8px", color:C.text, fontSize:13, boxSizing:"border-box", fontFamily:"'DM Mono',monospace" }} />
            </div>
          </div>
          <button onClick={()=>{ setSearchText(""); setMinAmount(""); setMaxAmount(""); setCatFilter(""); }}
            style={{ width:"100%", padding:"8px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, cursor:"pointer" }}>필터 초기화</button>
        </div>
      )}


      {/* 요약바 - 검색중엔 검색결과, 아니면 연도 총계 */}
      <div style={{ margin:"0 16px 16px", background:C.surface, borderRadius:12, padding:"12px 16px", border:`1px solid ${C.border}` }}>
        {activeFilterCount > 0 ? (
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ color:C.textMuted, fontSize:12 }}>검색 결과</span>
            <div style={{ display:"flex", gap:16 }}>
              <span style={{ color:C.expense, fontSize:13, fontWeight:700 }}>지출 {fmt(calcSummary(filtered).expense)}원</span>
              <span style={{ color:C.textMuted, fontSize:13 }}>{filtered.length}건</span>
            </div>
          </div>
        ) : (
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ color:C.textMuted, fontSize:12 }}>{selectedYear}년 전체 · {yearFiltered.length}건</span>
            <div style={{ display:"flex", gap:12 }}>
              <span style={{ color:C.expense, fontSize:13, fontWeight:700 }}>지출 {Math.round(summary.expense/10000)}만원</span>
              <span style={{ color:C.income, fontSize:13, fontWeight:700 }}>수입 {Math.round(summary.income/10000)}만원</span>
            </div>
          </div>
        )}
      </div>


      {/* 내역 목록 - 월별 그룹화 */}
      {filtered.length === 0 ? (
        <div style={{ background:C.surface, borderRadius:16, margin:"0 16px", border:`1px solid ${C.border}`, padding:"40px 20px", textAlign:"center" }}>
          <p style={{ color:C.textMuted, fontSize:32, margin:"0 0 10px" }}>🔍</p>
          <p style={{ color:C.textMuted, fontSize:14, margin:0 }}>검색 결과가 없어요</p>
        </div>
      ) : (() => {
        // 월별 그룹화
        const monthGroups = {};
        filtered.forEach(tx => {
          const ym = tx.date?.slice(0,7) || "미분류";
          if (!monthGroups[ym]) monthGroups[ym] = [];
          monthGroups[ym].push(tx);
        });
        const sortedMonths = Object.keys(monthGroups).sort((a,b)=>b.localeCompare(a));

        return sortedMonths.map(ym => {
          const txs = monthGroups[ym];
          const monthLabel = ym === "미분류" ? "미분류" : `${Number(ym.slice(5))}월`;
          const monthIncome = txs.reduce((s,t)=>t.type==="income"?s+t.amount:s, 0);
          const monthExpense = txs.reduce((s,t)=>t.type==="expense"?s+t.amount:s, 0);
          const isOpen = expandedMonths.has(ym);

          return (
            <div key={ym} style={{ margin:"0 16px 10px" }}>
              {/* 월별 subsum 헤더 */}
              <div onClick={()=>toggleMonth(ym)}
                style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
                  background:C.surfaceHigh, borderRadius:isOpen?"12px 12px 0 0":12,
                  padding:"10px 16px", cursor:"pointer",
                  border:`1px solid ${C.border}`, borderBottom:isOpen?"none":undefined }}>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ color:C.text, fontSize:13, fontWeight:700 }}>{monthLabel}</span>
                  <span style={{ color:C.textMuted, fontSize:11 }}>{txs.length}건</span>
                </div>
                <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                  {monthIncome > 0 && <span style={{ color:C.income, fontSize:12, fontWeight:600 }}>+{fmt(monthIncome)}</span>}
                  {monthExpense > 0 && <span style={{ color:C.expense, fontSize:12, fontWeight:600 }}>-{fmt(monthExpense)}</span>}
                  <span style={{ color:C.textMuted, fontSize:12, display:"inline-block", transition:"transform 0.2s", transform:isOpen?"rotate(0deg)":"rotate(0deg)" }}>{isOpen?"▼":"▶"}</span>
                </div>
              </div>

              {/* 월별 거래 목록 */}
              {isOpen && (
                <div className="tab-fade" style={{ background:C.surface, borderRadius:"0 0 12px 12px", border:`1px solid ${C.border}`, borderTop:"none", overflow:"hidden" }}>
                  {txs.map(tx=>(
                    <div key={tx.id}>
                      <TxRow tx={tx} />
                      {tx.is_group && expandedId===tx.id && (
                        <div style={{ background:C.surfaceHigh }}>
                          <GroupActionBar group={tx} onRename={renameGroup} onDelete={requestGroupDelete} />
                          {tx.children.map(child=>(
                            <div key={child.id}>
                              <TxRow tx={child} isChild parentId={tx.id} />
                            </div>
                          ))}
                          {/* 묶음 항목 추가 */}
                          {addingChildId===tx.id ? (
                            <div style={{ padding:"12px 16px", borderTop:`1px solid ${C.border}`, background:C.accentSoft }}>
                              <div style={{ display:"flex", gap:8, marginBottom:8, width:"100%" }}>
                                <input value={addChildForm.memo} onChange={e=>setAddChildForm(f=>({...f,memo:e.target.value}))}
                                  placeholder="사용처"
                                  style={{ flex:2, minWidth:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.text, fontSize:13, boxSizing:"border-box" }}/>
                                <input type="number" value={addChildForm.amount} onChange={e=>setAddChildForm(f=>({...f,amount:e.target.value}))}
                                  placeholder="금액"
                                  style={{ flex:1, minWidth:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.expense, fontSize:13, fontWeight:600, fontFamily:"'DM Mono',monospace", boxSizing:"border-box" }}/>
                              </div>
                              <select value={addChildForm.category} onChange={e=>setAddChildForm(f=>({...f,category:e.target.value}))}
                                style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", color:C.text, fontSize:13, boxSizing:"border-box", marginBottom:8 }}>
                                <option value="">카테고리 선택</option>
                                {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
                              </select>
                              <div style={{ display:"flex", gap:8 }}>
                                <button onClick={()=>{ setAddingChildId(null); setAddChildForm({memo:"",amount:"",category:""}); }}
                                  style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>취소</button>
                                <button onClick={()=>saveChildAdd(tx.id, tx.date)}
                                  disabled={!addChildForm.memo.trim()||!addChildForm.amount}
                                  style={{ flex:2, padding:"8px", borderRadius:8, border:"none", background:(addChildForm.memo.trim()&&addChildForm.amount)?C.accent:C.border, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>추가</button>
                              </div>
                            </div>
                          ) : (
                            <button onClick={()=>{ setAddingChildId(tx.id); setAddChildForm({memo:"",amount:"",category:tx.category||""}); }}
                              style={{ width:"100%", padding:"10px", border:"none", borderTop:`1px solid ${C.border}`, background:"transparent", color:C.accent, fontSize:13, fontWeight:600, cursor:"pointer" }}>
                              ＋ 항목 추가
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        });
      })()}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// 자연어 입력 화면
// ══════════════════════════════════════════════════════════════
const IMAGE_SYSTEM_PROMPT = `당신은 카드/결제 내역 이미지에서 거래 정보를 추출하는 전문가입니다.
이미지에서 모든 결제 내역을 찾아 반드시 JSON 배열 형태로만 응답하세요.
다른 텍스트, 설명, 마크다운 없이 순수 JSON 배열만 출력하세요.
응답 형식: [{"date":"YYYY-MM-DD","amount":숫자,"memo":"가맹점명","type":"expense","category":"카테고리","confidence":0.0~1.0}]
카테고리 목록: 식비, 교통, 쇼핑, 의료/건강, 생활/마트, 문화/여가, 여행, 월세/관리비, 구독서비스, 월급, 기타
날짜 없으면 오늘(${today()}) 사용. 금액은 원화 숫자만. 인식 불가하면 빈 배열 [] 반환`;

const GROUP_TEXT_PROMPT = `당신은 가계부 묶음 지출 파싱 전문가입니다.
사용자 입력에서 묶음 이름과 세부 항목들을 추출해 JSON으로만 응답하세요.
마크다운, 설명 없이 순수 JSON만 출력하세요.

응답 형식:
{"group_name":"묶음명","category":"카테고리","date":"YYYY-MM-DD","children":[{"memo":"항목명","amount":숫자,"category":"카테고리"}]}

카테고리: 식비, 교통, 쇼핑, 의료/건강, 생활/마트, 문화/여가, 여행, 월세/관리비, 구독서비스, 기타
날짜 없으면 오늘(${today()}) 사용. 금액은 원화 숫자만.`;

const GROUP_IMAGE_PROMPT = `당신은 카드/결제 내역 이미지에서 묶음 지출 정보를 추출하는 전문가입니다.
이미지의 모든 결제 내역을 하나의 묶음으로 묶어 JSON으로만 응답하세요.
마크다운, 설명 없이 순수 JSON만 출력하세요.

응답 형식:
{"group_name":"묶음명","category":"카테고리","date":"YYYY-MM-DD","children":[{"memo":"항목명","amount":숫자,"category":"카테고리"}]}

카테고리: 식비, 교통, 쇼핑, 의료/건강, 생활/마트, 문화/여가, 여행, 월세/관리비, 구독서비스, 기타
날짜 없으면 오늘(${today()}) 사용. 금액은 원화 숫자만.`;

function InputScreen() {
  const { addTransactions, setActiveTab, profile, token, allCategories } = useApp();

  // ── 탭 ─────────────────────────────────────────────────────
  const [inputTab, setInputTab] = useState("single"); // single | group

  // ── 단건 상태 ────────────────────────────────────────────────
  const [input,        setInput]        = useState("");
  const [parsed,       setParsed]       = useState(null);
  const [parsedList,   setParsedList]   = useState([]);
  const [step,         setStep]         = useState("input");
  const [isLoading,    setIsLoading]    = useState(false);
  const [loadingMsg,   setLoadingMsg]   = useState("");
  const [imgPreview,   setImgPreview]   = useState(null);
  const [imgBase64,    setImgBase64]    = useState(null);
  const [imgError,     setImgError]     = useState("");
  const [checkedIdx,   setCheckedIdx]   = useState([]);
  const [editingImgIdx,setEditingImgIdx]= useState(null);

  // ── 묶음 상태 ────────────────────────────────────────────────
  const [groupStep,      setGroupStep]      = useState("input"); // input | confirm | done
  const [groupInput,     setGroupInput]     = useState("");
  const [groupParsed,    setGroupParsed]    = useState(null); // {group_name, category, date, children:[]}
  const [groupImgPreview,setGroupImgPreview]= useState(null);
  const [groupImgBase64, setGroupImgBase64] = useState(null);
  const [groupImgError,  setGroupImgError]  = useState("");
  const [groupLoading,   setGroupLoading]   = useState(false);
  const [groupLoadMsg,   setGroupLoadMsg]   = useState("");
  // 직접 입력 모드
  const [groupManual,    setGroupManual]    = useState(false);
  const [manualName,     setManualName]     = useState("");
  const [manualCat,      setManualCat]      = useState("여행");
  const [manualDate,     setManualDate]     = useState(today());
  const [manualChildren, setManualChildren] = useState([{id:"mc1",memo:"",amount:"",category:"여행"}]);

  // ── 다중 항목 직접 입력 ───────────────────────────────────────
  const [singleManual,   setSingleManual]   = useState(false);
  const [multiType,       setMultiType]       = useState("expense");
  const [multiItems,      setMultiItems]      = useState([{ id:"mi1", memo:"", amount:"", category:"", date:today() }]);

  // ── STT ─────────────────────────────────────────────────────
  const [isRecording, setIsRecording] = useState(false);
  const [sttError,    setSttError]    = useState("");
  const [recSeconds,  setRecSeconds]  = useState(0);
  const recognitionRef = useRef(null);
  const timerRef       = useRef(null);
  const fileRef        = useRef(null);
  const groupFileRef   = useRef(null);

  const QUICK = ["오늘 마트에서 35000원 썼어","어제 버스 1400원","스타벅스 6500원","6월 월급 300만원 들어왔어"];
  const GROUP_QUICK = ["제주여행 숙박 15만 렌트카 8만 식비 3만","결혼식 축의금 10만 교통비 2만 식사 5만","회사 회식 식대 45000 택시 12000"];

  // ── 단건 파싱 (Gemini API) ────────────────────────────────────
  const handleTextParse = async () => {
    if(!input.trim()) return;
    setIsLoading(true); setLoadingMsg("AI가 분석 중...");
    try {
      const tok = localStorage.getItem("sb_token");
      const fid = profile?.family_id;
      // 카테고리 목록 동적으로 가져오기
      let categoryNames = [];
      let aiRules = [];
      try {
        const catList = await sb.select("categories", `family_id=eq.${fid}&is_parent=eq.false`, tok);
        categoryNames = catList?.filter(c => c.is_active !== false).map(c => c.name) || [];
        const famList = await sb.select("families", `id=eq.${fid}`, tok);
        aiRules = famList?.[0]?.ai_rules || [];
      } catch(e) {
        console.log("카테고리/규칙 로드 실패, 기본값 사용:", e.message);
      }

      const res = await fetch("/api/parse-transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input, categories: categoryNames, ai_rules: aiRules }),
      });
      const data = await res.json();
      if (!data.transactions?.length) throw new Error("파싱 실패");
      const t = data.transactions[0];
      setParsed({ ...t, icon: CAT_ICON_MAP[t.category] || "📦", confidence: 0.95 });
      setStep("confirm");
    } catch(e) {
      console.log("AI 파싱 실패, 로컬 파서 사용:", e.message);
      // 실패 시 로컬 파서로 폴백
      const amtM = input.match(/(\d[\d,]*)(만원|원|만)/);
      let amount = 0;
      if(amtM){ const r=amtM[1].replace(/,/g,""); amount=amtM[2].includes("만")?Number(r)*10000:Number(r); }
      const patterns = [
        {regex:/마트|이마트/,category:"생활/마트"},{regex:/버스|지하철|택시/,category:"교통"},
        {regex:/스타벅스|카페|커피/,category:"식비"},{regex:/월급|급여/,category:"월급",income:true},
        {regex:/약|병원|의료/,category:"의료/건강"},
      ];
      const m = patterns.find(p=>p.regex.test(input));
      const isIncome = m?.income || /수입|들어왔|입금/.test(input);
      const cat = m?.category || "기타";
      setParsed({ type:isIncome?"income":"expense", amount:amount||10000, category:cat,
        icon:CAT_ICON_MAP[cat]||"📦", memo:input.match(/[가-힣a-zA-Z]+/)?.[0]||input.slice(0,6), date:today(), confidence:0.7 });
      setStep("confirm");
    }
    setIsLoading(false); setLoadingMsg("");
  };

  // ── STT ─────────────────────────────────────────────────────
  const startRecording = (setter) => {
    setSttError("");
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){setSttError("이 브라우저는 음성 인식을 지원하지 않아요 (Chrome 권장)");return;}
    const rec=new SR();rec.lang="ko-KR";rec.continuous=true;rec.interimResults=true;
    let finalText="";
    rec.onresult=(e)=>{
      let interim="";
      for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=t;else interim=t;}
      setter(finalText+interim);
    };
    rec.onerror=(e)=>{setSttError(e.error==="not-allowed"?"마이크 권한을 허용해주세요":`오류: ${e.error}`);stopRecording();};
    rec.onend=()=>stopRecording();
    rec.start();recognitionRef.current=rec;
    setIsRecording(true);setRecSeconds(0);
    timerRef.current=setInterval(()=>setRecSeconds(s=>s+1),1000);
  };
  const stopRecording=()=>{recognitionRef.current?.stop();recognitionRef.current=null;clearInterval(timerRef.current);setIsRecording(false);};
  const fmtSec=(s)=>`${Math.floor(s/60).toString().padStart(2,"0")}:${(s%60).toString().padStart(2,"0")}`;

  // ── 이미지 (단건) ────────────────────────────────────────────
  const handleFileChange=(e)=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!file.type.startsWith("image/")){setImgError("이미지 파일만 업로드할 수 있어요");return;}
    if(file.size>5*1024*1024){setImgError("5MB 이하 이미지만 가능해요");return;}
    setImgError("");
    const reader=new FileReader();
    reader.onload=(ev)=>{setImgPreview(ev.target.result);setImgBase64(ev.target.result.split(",")[1]);};
    reader.readAsDataURL(file);
  };

  const handleImageParse=async()=>{
    if(!imgBase64)return;
    setIsLoading(true);setLoadingMsg("이미지 분석 중...");
    try{
      const res=await fetch("/api/parse-image",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({imageBase64:imgBase64,mode:"single"})});
      const rawText = await res.text();
      console.log("parse-image 응답 상태:", res.status, "원본:", rawText.slice(0,500));
      if(!res.ok){setImgError(`서버 오류(${res.status}): ${rawText.slice(0,150)}`);setIsLoading(false);setLoadingMsg("");return;}
      let data;
      try{ data = JSON.parse(rawText); }
      catch(e){ setImgError("응답 파싱 실패: "+rawText.slice(0,150)); setIsLoading(false); setLoadingMsg(""); return; }
      if(data.error){setImgError("오류: "+data.error);setIsLoading(false);setLoadingMsg("");return;}
      if(!data.transactions?.length){setImgError("결제 내역을 찾지 못했어요.");setIsLoading(false);setLoadingMsg("");return;}
      const enriched=data.transactions.map(item=>({...item,icon:CAT_ICON_MAP[item.category]||"📦"}));
      setParsedList(enriched);setCheckedIdx(enriched.map((_,i)=>i));setStep("img_confirm");
    }catch(e){console.log("parse-image 호출 에러:", e);setImgError("분석 중 오류: "+e.name+" - "+e.message);}
    setIsLoading(false);setLoadingMsg("");
  };

  // ── 이미지 (묶음) ────────────────────────────────────────────
  const handleGroupFileChange=(e)=>{
    const file=e.target.files?.[0];if(!file)return;
    if(!file.type.startsWith("image/")){setGroupImgError("이미지 파일만 업로드할 수 있어요");return;}
    setGroupImgError("");
    const reader=new FileReader();
    reader.onload=(ev)=>{setGroupImgPreview(ev.target.result);setGroupImgBase64(ev.target.result.split(",")[1]);};
    reader.readAsDataURL(file);
  };

  const handleGroupImageParse=async()=>{
    if(!groupImgBase64)return;
    setGroupLoading(true);setGroupLoadMsg("이미지에서 묶음 항목 분석 중...");
    try{
      const res=await fetch("/api/parse-image",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({imageBase64:groupImgBase64,mode:"group"})});
      const rawText = await res.text();
      console.log("parse-image 응답 상태:", res.status, "원본:", rawText.slice(0,500));
      if(!res.ok){setGroupImgError(`서버 오류(${res.status}): ${rawText.slice(0,150)}`);setGroupLoading(false);setGroupLoadMsg("");return;}
      let data;
      try{ data = JSON.parse(rawText); }
      catch(e){ setGroupImgError("응답 파싱 실패: "+rawText.slice(0,150)); setGroupLoading(false); setGroupLoadMsg(""); return; }
      if(data.error){setGroupImgError("오류: "+data.error);setGroupLoading(false);setGroupLoadMsg("");return;}
      if(!data.group?.children?.length){setGroupImgError("항목을 찾지 못했어요.");setGroupLoading(false);setGroupLoadMsg("");return;}
      setGroupParsed(data.group);setGroupStep("confirm");
    }catch(e){
      console.log("parse-image 호출 에러 name:", e.name, "message:", e.message, "전체:", String(e));
      setGroupImgError("분석 중 오류: "+e.name+" - "+e.message);
    }
    setGroupLoading(false);setGroupLoadMsg("");
  };

  // ── 묶음 자연어 로컬 파서 ────────────────────────────────────
  const parseGroupText = (text) => {
    // 카테고리 키워드 매핑
    const catMap = [
      { regex:/숙박|호텔|펜션|모텔|리조트/,   cat:"여행" },
      { regex:/렌트카|렌터카|택시|버스|기차|항공|비행|ktx/, cat:"교통" },
      { regex:/식비|밥|식사|음식|점심|저녁|아침|카페|커피/, cat:"식비" },
      { regex:/쇼핑|구매|마트|편의점|백화점/,   cat:"쇼핑" },
      { regex:/입장|티켓|관광|여가|영화|공연/,  cat:"문화/여가" },
      { regex:/기념품|선물/,                    cat:"쇼핑" },
      { regex:/주유|기름/,                      cat:"교통" },
      { regex:/약|병원|의료/,                   cat:"의료/건강" },
    ];
    const getCatFromMemo = (memo) => {
      const m = catMap.find(p => p.regex.test(memo));
      return m ? m.cat : "기타";
    };

    // 금액 추출: 숫자+단위 패턴
    const extractAmount = (str) => {
      const m = str.match(/(\d[\d,]*)(\s*)(만원|만|원)/);
      if (!m) return null;
      const n = Number(m[1].replace(/,/g, ""));
      return m[3].includes("만") ? n * 10000 : n;
    };

    // "제주여행 숙박 15만 렌트카 8만 식비 3만" 같은 패턴 파싱
    // 전략: 첫 토큰을 묶음명 후보로 보고, 이후 [메모 금액]+ 패턴 반복 매칭
    const tokens = text.trim().split(/\s+/);
    const children = [];
    let groupName = "";
    let i = 0;

    // 첫 토큰이 금액이 아니면 묶음명
    if (i < tokens.length && !extractAmount(tokens[i])) {
      groupName = tokens[i];
      i++;
    }

    // [메모 금액]+ 반복 파싱
    while (i < tokens.length) {
      const memoToken = tokens[i];
      // 다음 토큰이 금액이면 쌍으로 묶기
      if (i + 1 < tokens.length) {
        const amt = extractAmount(tokens[i + 1]);
        if (amt !== null) {
          const cat = getCatFromMemo(memoToken);
          children.push({ memo: memoToken, amount: amt, category: cat });
          i += 2;
          continue;
        }
      }
      // 현재 토큰 자체에 금액이 포함된 경우: "숙박15만"
      const combined = extractAmount(memoToken);
      if (combined !== null && i > 0) {
        const prevMemo = tokens[i - 1];
        children[children.length - 1] = {
          ...children[children.length - 1],
          amount: combined,
        };
        i++;
        continue;
      }
      // 금액 없는 토큰은 묶음명 후보 (groupName 미설정 시)
      if (!groupName) groupName = memoToken;
      i++;
    }

    // 묶음명 자동 결정
    if (!groupName) groupName = text.split(/\s+/)[0] || "묶음";

    // 메인 카테고리: 첫 항목 또는 묶음명 기준
    const mainCat = catMap.find(p => p.regex.test(groupName))?.cat ||
                    (children[0]?.category) || "기타";

    return {
      group_name: groupName,
      category:   mainCat,
      date:       today(),
      children:   children.length > 0 ? children : [{ memo:"", amount:0, category:"기타" }],
    };
  };

  // ── 묶음 자연어 파싱 (Gemini API → 실패 시 로컬 파서) ────────
  const handleGroupTextParse=async()=>{
    if(!groupInput.trim())return;
    setGroupLoading(true);setGroupLoadMsg("묶음 항목 분석 중...");
    try{
      const tok = localStorage.getItem("sb_token");
      const fid = profile?.family_id;
      let categoryNames = [];
      let aiRules = [];
      try {
        const catList = await sb.select("categories", `family_id=eq.${fid}&is_parent=eq.false`, tok);
        categoryNames = catList?.filter(c => c.is_active !== false).map(c => c.name) || [];
        const famList = await sb.select("families", `id=eq.${fid}`, tok);
        aiRules = famList?.[0]?.ai_rules || [];
      } catch(e) {
        console.log("카테고리/규칙 로드 실패:", e.message);
      }

      const res = await fetch("/api/parse-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: groupInput, categories: categoryNames, ai_rules: aiRules }),
      });
      const data = await res.json();
      if(!data.group?.children?.length) throw new Error("empty");
      setGroupParsed(data.group);setGroupStep("confirm");
    }catch{
      const fallback = parseGroupText(groupInput);
      setGroupParsed(fallback);
      setGroupStep("confirm");
    }
    setGroupLoading(false);setGroupLoadMsg("");
  };

  // ── 직접입력 묶음 저장 ───────────────────────────────────────
  const saveManualGroup=()=>{
    if(!manualName.trim())return;
    const validKids=manualChildren.filter(c=>c.memo&&c.amount).map(c=>({id:uid(),memo:c.memo,amount:Number(c.amount),category:c.category,date:manualDate,type:"expense"}));
    if(!validKids.length)return;
    const total=validKids.reduce((s,c)=>s+c.amount,0);
    addTransactions([{id:uid(),type:"expense",amount:total,memo:manualName,date:manualDate,category:manualCat,is_group:true,child_count:validKids.length,children:validKids}]);
    resetGroup();setActiveTab("transactions");
  };

  // ── AI 파싱 묶음 저장 ────────────────────────────────────────
  const saveGroupParsed=()=>{
    if(!groupParsed)return;
    const kids=groupParsed.children.map(c=>({id:uid(),...c,date:groupParsed.date||today(),type:"expense"}));
    const total=kids.reduce((s,c)=>s+c.amount,0);
    addTransactions([{id:uid(),type:"expense",amount:total,memo:groupParsed.group_name,date:groupParsed.date||today(),category:groupParsed.category||"기타",is_group:true,child_count:kids.length,children:kids}]);
    setGroupStep("done");setTimeout(()=>{resetGroup();setActiveTab("transactions");},1200);
  };

  const resetAll=()=>{
    setStep("input");setInput("");setParsed(null);setParsedList([]);
    setImgPreview(null);setImgBase64(null);setImgError("");setCheckedIdx([]);setEditingImgIdx(null);
    if(fileRef.current)fileRef.current.value="";
  };
  const resetGroup=()=>{
    setGroupStep("input");setGroupInput("");setGroupParsed(null);
    setGroupImgPreview(null);setGroupImgBase64(null);setGroupImgError("");
    setGroupManual(false);setManualName("");setManualCat("여행");setManualDate(today());
    setManualChildren([{id:"mc1",memo:"",amount:"",category:"식비"}]);
    if(groupFileRef.current)groupFileRef.current.value="";
  };

  const toggleCheck=(i)=>setCheckedIdx(p=>p.includes(i)?p.filter(x=>x!==i):[...p,i]);
  const handleSaveSingle=()=>{
    if(!parsed)return;
    addTransactions([{id:uid(),...parsed,is_group:false}]);
    setStep("done");setTimeout(()=>{resetAll();setActiveTab("transactions");},1200);
  };
  const handleSaveMulti=()=>{
    addTransactions(checkedIdx.map(i=>({id:uid(),...parsedList[i],is_group:false})));
    setStep("done");setTimeout(()=>{resetAll();setActiveTab("transactions");},1200);
  };

  // ── 렌더 ────────────────────────────────────────────────────
  return (
    <div style={{padding:"0 0 80px"}}>
      {/* 헤더 + 탭 전환 */}
      <div style={{padding:"28px 20px 0",marginBottom:16}}>
        <p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px",letterSpacing:1,textTransform:"uppercase"}}>AI 입력</p>
        <h2 style={{color:C.text,fontSize:20,margin:"0 0 16px",fontWeight:700}}>무엇을 기록할까요?</h2>
        {/* 일반 / 묶음 탭 */}
        <div style={{display:"flex",background:C.surfaceHigh,borderRadius:12,padding:4,gap:4}}>
          {[{v:"single",label:"일반 항목",icon:"📝"},{v:"group",label:"묶음 항목",icon:"📦"}].map(t=>(
            <button key={t.v} onClick={()=>{setInputTab(t.v);resetAll();resetGroup();}}
              style={{flex:1,padding:"10px",borderRadius:9,border:"none",background:inputTab===t.v?C.accent:"transparent",
                color:inputTab===t.v?"#fff":C.textMuted,fontSize:13,fontWeight:inputTab===t.v?700:400,cursor:"pointer",transition:"all 0.2s",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ════════════════════ 일반 입력 탭 ════════════════════ */}
      {inputTab==="single" && (
        <div style={{padding:"0 16px"}}>

          {step==="done" && (
            <div style={{textAlign:"center",padding:"60px 0"}}>
              <div style={{fontSize:56,marginBottom:16}}>✅</div>
              <p style={{color:C.income,fontSize:18,fontWeight:700,margin:"0 0 8px"}}>저장 완료!</p>
              <p style={{color:C.textMuted,fontSize:13,margin:0}}>내역 탭으로 이동합니다...</p>
            </div>
          )}

          {step==="confirm" && parsed && (
            <div>
              <div style={{background:C.surface,borderRadius:16,padding:"20px",border:`1px solid ${C.border}`,marginBottom:16}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:16}}>
                  <p style={{color:C.textMuted,fontSize:12,margin:0}}>{parsed.confidence>=0.9?"AI가 이렇게 이해했어요":"직접 확인해주세요"} · 수정 가능해요</p>
                  <div style={{display:"flex",alignItems:"center",gap:4}}>
                    <div style={{width:6,height:6,borderRadius:"50%",background:parsed.confidence>=0.9?C.income:"#E67E22"}}/>
                    <span style={{color:parsed.confidence>=0.9?C.income:"#E67E22",fontSize:11}}>
                      {parsed.confidence>=0.9?`AI 분석 ${Math.round(parsed.confidence*100)}%`:"로컬 파싱"}
                    </span>
                  </div>
                </div>
                <div style={{background:C.surfaceHigh,borderRadius:10,padding:"10px 14px",marginBottom:16}}>
                  <p style={{color:C.textMuted,fontSize:11,margin:"0 0 3px"}}>입력 내용</p>
                  <p style={{color:C.textSub,fontSize:13,margin:0}}>"{input}"</p>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${C.border}`}}>
                  <span style={{color:C.textMuted,fontSize:13}}>유형</span>
                  <div style={{display:"flex",gap:6}}>
                    {["expense","income"].map(t=>(
                      <button key={t} onClick={()=>setParsed(p=>({...p,type:t}))}
                        style={{padding:"4px 12px",borderRadius:20,border:`1px solid ${parsed.type===t?(t==="income"?C.income:C.expense):C.border}`,background:parsed.type===t?(t==="income"?C.income+"22":C.expense+"22"):"transparent",color:parsed.type===t?(t==="income"?C.income:C.expense):C.textMuted,fontSize:12,fontWeight:600,cursor:"pointer"}}>
                        {t==="income"?"💰 수입":"💸 지출"}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${C.border}`,gap:12}}>
                  <span style={{color:C.textMuted,fontSize:13,flexShrink:0}}>금액</span>
                  <div style={{display:"flex",alignItems:"center",gap:4}}>
                    <input type="text" value={fmt(parsed.amount)} onChange={e=>setParsed(p=>({...p,amount:Number(e.target.value.replace(/,/g,""))}))}
                      style={{width:110,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"5px 10px",color:parsed.type==="income"?C.income:C.expense,fontSize:14,fontWeight:700,textAlign:"right",fontFamily:"'DM Mono',monospace"}}/>
                    <span style={{color:C.textMuted,fontSize:13}}>원</span>
                  </div>
                </div>
                <div style={{padding:"10px 0",borderBottom:`1px solid ${C.border}`}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <span style={{color:C.textMuted,fontSize:13}}>카테고리</span>
                  </div>
                  <select value={parsed.category}
                    onChange={e=>{ const c=allCategories.find(c=>c.name===e.target.value); setParsed(p=>({...p,category:e.target.value,icon:c?.icon||"📦"})); }}
                    style={{width:"100%",background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 14px",color:C.text,fontSize:14,boxSizing:"border-box"}}>
                    {allCategories.filter(c=>c.type===parsed.type).map(c=>(
                      <option key={c.id} value={c.name}>{c.icon} {c.name}</option>
                    ))}
                  </select>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${C.border}`,gap:12}}>
                  <span style={{color:C.textMuted,fontSize:13,flexShrink:0}}>사용처</span>
                  <input type="text" value={parsed.memo} onChange={e=>setParsed(p=>({...p,memo:e.target.value}))}
                    style={{flex:1,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"5px 10px",color:C.text,fontSize:13,textAlign:"right"}}/>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",gap:12}}>
                  <span style={{color:C.textMuted,fontSize:13,flexShrink:0}}>날짜</span>
                  <input type="date" value={parsed.date} onChange={e=>setParsed(p=>({...p,date:e.target.value}))}
                    style={{background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"5px 10px",color:C.text,fontSize:13}}/>
                </div>
              </div>
              <div style={{display:"flex",gap:10}}>
                <button onClick={resetAll} style={{flex:1,padding:"14px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:15,cursor:"pointer"}}>다시 입력</button>
                <button onClick={handleSaveSingle} style={{flex:2,padding:"14px",borderRadius:12,border:"none",background:C.accent,color:"#fff",fontSize:15,fontWeight:700,cursor:"pointer"}}>저장하기</button>
              </div>
            </div>
          )}

          {step==="img_confirm" && (
            <div>
              <div style={{display:"flex",alignItems:"center",gap:12,background:C.surface,borderRadius:14,padding:"12px 14px",border:`1px solid ${C.border}`,marginBottom:16}}>
                <img src={imgPreview} alt="" style={{width:52,height:52,borderRadius:8,objectFit:"cover",border:`1px solid ${C.border}`}}/>
                <div>
                  <p style={{color:C.text,fontSize:13,fontWeight:600,margin:"0 0 3px"}}>이미지 분석 완료</p>
                  <p style={{color:C.income,fontSize:12,margin:0}}>{parsedList.length}건 · 탭하면 수정 가능해요</p>
                </div>
              </div>
              <div style={{background:C.surface,borderRadius:16,border:`1px solid ${C.border}`,overflow:"hidden",marginBottom:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"11px 16px",borderBottom:`1px solid ${C.border}`,background:C.surfaceHigh}}>
                  <span style={{color:C.textMuted,fontSize:12}}>저장할 항목 선택</span>
                  <button onClick={()=>setCheckedIdx(checkedIdx.length===parsedList.length?[]:[...parsedList.map((_,i)=>i)])}
                    style={{color:C.accent,fontSize:12,fontWeight:600,background:"transparent",border:"none",cursor:"pointer"}}>
                    {checkedIdx.length===parsedList.length?"전체 해제":"전체 선택"}
                  </button>
                </div>
                {parsedList.map((item,i)=>{ const isEO=editingImgIdx===i; return (
                  <div key={i} style={{borderBottom:`1px solid ${C.border}`}}>
                    <div style={{display:"flex",alignItems:"center",padding:"13px 16px",background:isEO?C.accentSoft:"transparent"}}>
                      <div onClick={e=>{e.stopPropagation();toggleCheck(i);}} style={{width:20,height:20,borderRadius:6,border:`2px solid ${checkedIdx.includes(i)?C.accent:C.border}`,background:checkedIdx.includes(i)?C.accent:"transparent",display:"flex",alignItems:"center",justifyContent:"center",marginRight:12,flexShrink:0,cursor:"pointer"}}>
                        {checkedIdx.includes(i)&&<span style={{color:"#fff",fontSize:12,fontWeight:700}}>✓</span>}
                      </div>
                      <div onClick={()=>setEditingImgIdx(isEO?null:i)} style={{flex:1,display:"flex",alignItems:"center",gap:10,cursor:"pointer"}}>
                        <div style={{width:34,height:34,borderRadius:9,background:(getCat(item.category,allCategories).color||C.accent)+"22",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>{item.icon}</div>
                        <div style={{flex:1,minWidth:0}}>
                          <p style={{color:C.text,fontSize:13,fontWeight:500,margin:"0 0 2px",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.memo}</p>
                          <p style={{color:C.textMuted,fontSize:10,margin:0}}>{item.date} · {item.category}</p>
                        </div>
                        <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                          <span style={{color:item.type==="income"?C.income:C.expense,fontSize:13,fontWeight:700,fontFamily:"'DM Mono',monospace"}}>{fmt(item.amount)}원</span>
                          <span style={{color:isEO?C.accent:C.textMuted,fontSize:11,border:`1px solid ${isEO?C.accent:C.border}`,borderRadius:6,padding:"2px 7px",background:isEO?C.accentSoft:"transparent"}}>{isEO?"닫기":"수정"}</span>
                        </div>
                      </div>
                    </div>
                    {isEO&&(
                      <div style={{padding:"14px 16px",background:"#13172280",borderTop:`1px solid ${C.border}`}}>
                        <div style={{display:"grid",gridTemplateColumns:"1fr minmax(120px,1fr)",gap:8,marginBottom:8}}>
                          <div><p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px"}}>금액</p>
                            <input type="text" value={fmt(item.amount)} onChange={e=>setParsedList(l=>l.map((x,j)=>j===i?{...x,amount:Number(e.target.value.replace(/,/g,""))}:x))}
                              style={{width:"100%",minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 10px",color:C.expense,fontSize:13,fontWeight:700,boxSizing:"border-box",fontFamily:"'DM Mono',monospace"}}/></div>
                          <div><p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px"}}>날짜</p>
                            <input type="date" value={item.date} onChange={e=>setParsedList(l=>l.map((x,j)=>j===i?{...x,date:e.target.value}:x))}
                              style={{width:"100%",minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 8px",color:C.text,fontSize:12,boxSizing:"border-box",overflow:"hidden"}}/></div>
                        </div>
                        <div style={{marginBottom:8}}><p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px"}}>사용처</p>
                          <input type="text" value={item.memo} onChange={e=>setParsedList(l=>l.map((x,j)=>j===i?{...x,memo:e.target.value}:x))}
                            style={{width:"100%",background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 10px",color:C.text,fontSize:13,boxSizing:"border-box"}}/></div>
                        <div><p style={{color:C.textMuted,fontSize:11,margin:"0 0 5px"}}>카테고리</p>
                          <select value={item.category}
                            onChange={e=>{ const c=allCategories.find(c=>c.name===e.target.value); setParsedList(l=>l.map((x,j)=>j===i?{...x,category:e.target.value,icon:c?.icon||"📦"}:x)); }}
                            style={{width:"100%",background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 10px",color:C.text,fontSize:12,boxSizing:"border-box"}}>
                            {allCategories.filter(c=>c.type===item.type).map(c=>(
                              <option key={c.id} value={c.name}>{c.icon} {c.name}</option>
                            ))}
                          </select></div>
                      </div>
                    )}
                  </div>
                );})}
              </div>
              {checkedIdx.length>0&&(
                <div style={{background:C.accentSoft,borderRadius:10,padding:"10px 14px",marginBottom:14,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span style={{color:C.accent,fontSize:13,fontWeight:600}}>{checkedIdx.length}건 선택됨</span>
                  <span style={{color:C.expense,fontSize:13,fontWeight:700,fontFamily:"'DM Mono',monospace"}}>-{fmt(checkedIdx.reduce((s,i)=>s+(parsedList[i].type==="expense"?parsedList[i].amount:0),0))}원</span>
                </div>
              )}
              <div style={{display:"flex",gap:10}}>
                <button onClick={resetAll} style={{flex:1,padding:"14px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:15,cursor:"pointer"}}>취소</button>
                <button onClick={handleSaveMulti} disabled={checkedIdx.length===0}
                  style={{flex:2,padding:"14px",borderRadius:12,border:"none",background:checkedIdx.length>0?C.accent:C.border,color:"#fff",fontSize:15,fontWeight:700,cursor:checkedIdx.length>0?"pointer":"default"}}>
                  {checkedIdx.length}건 저장하기
                </button>
              </div>
            </div>
          )}

          {step==="input" && (
            <div>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleFileChange} style={{display:"none"}}/>

              {singleManual ? (
                <div>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                    <p style={{color:C.text,fontSize:14,fontWeight:600,margin:0}}>직접 입력</p>
                    <button onClick={()=>setSingleManual(false)} style={{color:C.accent,fontSize:12,background:"transparent",border:"none",cursor:"pointer"}}>← AI 입력으로</button>
                  </div>
                  <div style={{display:"flex",gap:6,marginBottom:14}}>
                    {["expense","income"].map(t=>(
                      <button key={t} onClick={()=>{
                        setMultiType(t);
                        const firstCat = allCategories.find(c=>c.type===t)?.name||"";
                        setMultiItems(p=>p.map(it=>({...it,category:firstCat})));
                      }}
                        style={{flex:1,padding:"9px",borderRadius:10,border:`1px solid ${multiType===t?(t==="income"?C.income:C.expense):C.border}`,background:multiType===t?(t==="income"?C.income+"22":C.expense+"22"):"transparent",color:multiType===t?(t==="income"?C.income:C.expense):C.textMuted,fontSize:12,fontWeight:600,cursor:"pointer"}}>
                        {t==="expense"?"💸 지출":"💰 수입"}
                      </button>
                    ))}
                  </div>

                  <p style={{color:C.textMuted,fontSize:11,margin:"0 0 8px",fontWeight:600}}>항목</p>
                  {multiItems.map((item,i)=>(
                    <div key={item.id} style={{background:C.surface,borderRadius:12,padding:"12px",marginBottom:8,border:`1px solid ${C.border}`}}>
                      <div style={{display:"grid",gridTemplateColumns:"minmax(132px,1.1fr) 1fr auto",gap:6,marginBottom:6,alignItems:"center"}}>
                        <input type="date" value={item.date} onChange={e=>{
                          const val=e.target.value;
                          setMultiItems(p=>p.map((x,j)=>j===i?{...x,date:val}:x));
                        }}
                          style={{minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"0 8px",color:C.text,fontSize:12,boxSizing:"border-box",width:"100%",height:36,overflow:"hidden"}}/>
                        <select value={item.category} onChange={e=>{
                          const val=e.target.value;
                          setMultiItems(p=>p.map((x,j)=>j===i?{...x,category:val}:x));
                        }}
                          style={{minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"0 8px",color:C.text,fontSize:12,boxSizing:"border-box",width:"100%",height:36,overflow:"hidden"}}>
                          <option value="">카테고리</option>
                          {allCategories.filter(c=>c.type===multiType).map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
                        </select>
                        {multiItems.length>1 && (
                          <button onClick={()=>setMultiItems(p=>p.filter((_,j)=>j!==i))}
                            style={{padding:"0 10px",height:36,borderRadius:8,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:12,cursor:"pointer",flexShrink:0}}>✕</button>
                        )}
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                        <input value={item.memo} onChange={e=>{
                          const val=e.target.value;
                          setMultiItems(p=>p.map((x,j)=>j===i?{...x,memo:val}:x));
                        }} placeholder={`항목 ${i+1} 사용처`}
                          style={{minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 10px",color:C.text,fontSize:13,boxSizing:"border-box",width:"100%"}}/>
                        <input type="number" value={item.amount} onChange={e=>{
                          const val=e.target.value;
                          setMultiItems(p=>p.map((x,j)=>j===i?{...x,amount:val}:x));
                        }} placeholder="금액"
                          style={{minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 10px",color:multiType==="income"?C.income:C.expense,fontSize:13,fontWeight:600,fontFamily:"'DM Mono',monospace",boxSizing:"border-box",width:"100%"}}/>
                      </div>
                    </div>
                  ))}

                  {multiItems.some(it=>it.amount) && (
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,padding:"0 4px"}}>
                      <span style={{color:C.textMuted,fontSize:12}}>{multiItems.filter(it=>it.amount).length}건</span>
                      <span style={{color:multiType==="income"?C.income:C.expense,fontSize:15,fontWeight:700,fontFamily:"'DM Mono',monospace"}}>
                        {fmt(multiItems.reduce((s,it)=>s+(Number(it.amount)||0),0))}원
                      </span>
                    </div>
                  )}

                  <button onClick={()=>setMultiItems(p=>[...p,{id:"mi"+Date.now(),memo:"",amount:"",category:allCategories.find(c=>c.type===multiType)?.name||"",date:today()}])}
                    style={{width:"100%",padding:"10px",borderRadius:10,border:`1px dashed ${C.border}`,background:"transparent",color:C.textMuted,fontSize:13,cursor:"pointer",marginBottom:16}}>
                    + 항목 추가
                  </button>

                  <div style={{display:"flex",gap:10}}>
                    <button onClick={()=>setSingleManual(false)}
                      style={{flex:1,padding:"14px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:15,cursor:"pointer"}}>취소</button>
                    <button onClick={()=>{
                      const validItems = multiItems.filter(it=>it.amount && it.memo.trim());
                      if(!validItems.length) return;
                      addTransactions(validItems.map(it=>({
                        id:uid(), type:multiType, amount:Number(it.amount),
                        memo:it.memo.trim(), category:it.category||allCategories.find(c=>c.type===multiType)?.name||"기타",
                        date:it.date||today(), is_group:false,
                      })));
                      setSingleManual(false);
                      setMultiType("expense");
                      setMultiItems([{id:"mi1",memo:"",amount:"",category:"",date:today()}]);
                      setStep("done");
                      setTimeout(()=>{resetAll();setActiveTab("transactions");},1200);
                    }} disabled={!multiItems.some(it=>it.amount && it.memo.trim())}
                      style={{flex:2,padding:"14px",borderRadius:12,border:"none",background:multiItems.some(it=>it.amount && it.memo.trim())?C.accent:C.border,color:"#fff",fontSize:15,fontWeight:700,cursor:"pointer"}}>
                      {multiItems.filter(it=>it.amount && it.memo.trim()).length || ""}건 저장하기
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div style={{background:C.surface,borderRadius:16,border:`1px solid ${isRecording?C.expense:C.border}`,marginBottom:14,transition:"border-color 0.2s"}}>
                    {isRecording&&(
                      <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 14px 0"}}>
                        <div style={{width:8,height:8,borderRadius:"50%",background:C.expense,animation:"pulse 1s ease-in-out infinite"}}/>
                        <span style={{color:C.expense,fontSize:12,fontWeight:600}}>녹음 중</span>
                        <span style={{color:C.textMuted,fontSize:12,fontFamily:"'DM Mono',monospace"}}>{fmtSec(recSeconds)}</span>
                      </div>
                    )}
                    <div style={{display:"flex",alignItems:"flex-end",gap:4,padding:"4px"}}>
                      <textarea value={input} onChange={e=>setInput(e.target.value)}
                        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();handleTextParse();}}}
                        placeholder={isRecording?"🎙 음성을 인식하고 있어요...":"예) 오늘 마트에서 35000원 썼어\n어제 버스 1400원 냈어"} rows={3}
                        style={{flex:1,background:"transparent",border:"none",outline:"none",color:C.text,fontSize:15,resize:"none",padding:"10px 10px 10px 14px",fontFamily:"inherit",lineHeight:1.6}}/>
                      <button onClick={isRecording?stopRecording:()=>startRecording(setInput)}
                        style={{width:42,height:42,borderRadius:12,border:`1px solid ${isRecording?"#FF4444":C.border}`,marginBottom:8,background:isRecording?"#FF4444":"transparent",color:isRecording?"#fff":C.textMuted,fontSize:18,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {isRecording?"⏹":"🎙"}
                      </button>
                      <button onClick={handleTextParse} disabled={!input.trim()||isLoading}
                        style={{margin:"0 8px 8px 0",width:42,height:42,borderRadius:12,border:"none",background:input.trim()?C.accent:C.border,color:"#fff",fontSize:18,cursor:input.trim()?"pointer":"default",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {isLoading?<div style={{width:16,height:16,border:"2px solid rgba(255,255,255,0.3)",borderTopColor:"#fff",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>:"↑"}
                      </button>
                    </div>
                  </div>
                  {sttError&&<div style={{background:"#FF444411",border:"1px solid #FF444433",borderRadius:10,padding:"8px 12px",marginBottom:12}}><span style={{color:"#FF6666",fontSize:12}}>⚠️ {sttError}</span></div>}
                  {imgPreview?(
                    <div style={{background:C.surface,borderRadius:16,border:`1px solid ${C.border}`,overflow:"hidden",marginBottom:14}}>
                      <div style={{position:"relative"}}>
                        <img src={imgPreview} alt="" style={{width:"100%",maxHeight:200,objectFit:"contain",background:C.surfaceHigh,display:"block"}}/>
                        <button onClick={()=>{setImgPreview(null);setImgBase64(null);setImgError("");if(fileRef.current)fileRef.current.value="";}}
                          style={{position:"absolute",top:8,right:8,width:28,height:28,borderRadius:"50%",background:"rgba(0,0,0,0.6)",border:"none",color:"#fff",fontSize:14,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
                      </div>
                      <div style={{padding:"12px 14px"}}>
                        <p style={{color:C.textMuted,fontSize:11,margin:"0 0 10px"}}>카드 사용내역, 문자 캡처, 영수증 사진을 분석합니다</p>
                        <button onClick={handleImageParse} disabled={isLoading}
                          style={{width:"100%",padding:"13px",borderRadius:10,border:"none",background:isLoading?C.border:C.accent,color:"#fff",fontSize:14,fontWeight:700,cursor:isLoading?"default":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                          {isLoading?<><div style={{width:16,height:16,border:"2px solid rgba(255,255,255,0.3)",borderTopColor:"#fff",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>{loadingMsg}</>:"🔍 이미지 분석하기"}
                        </button>
                      </div>
                    </div>
                  ):(
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14}}>
                      <button onClick={()=>{if(fileRef.current){fileRef.current.setAttribute("capture","camera");fileRef.current.click();}}}
                        style={{padding:"14px 10px",borderRadius:14,border:`1px dashed ${C.border}`,background:C.surface,color:C.textSub,fontSize:13,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
                        <span style={{fontSize:24}}>📷</span><span style={{fontWeight:600}}>카메라 촬영</span><span style={{fontSize:10,color:C.textMuted}}>영수증 · 문자 화면</span>
                      </button>
                      <button onClick={()=>{if(fileRef.current){fileRef.current.removeAttribute("capture");fileRef.current.click();}}}
                        style={{padding:"14px 10px",borderRadius:14,border:`1px dashed ${C.border}`,background:C.surface,color:C.textSub,fontSize:13,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
                        <span style={{fontSize:24}}>🖼️</span><span style={{fontWeight:600}}>앨범에서 선택</span><span style={{fontSize:10,color:C.textMuted}}>캡처 이미지 · 스크린샷</span>
                      </button>
                    </div>
                  )}
                  {imgError&&<p style={{color:C.expense,fontSize:12,margin:"0 0 12px",textAlign:"center"}}>{imgError}</p>}
                  <p style={{color:C.textMuted,fontSize:12,margin:"0 0 8px"}}>빠른 예시</p>
                  <div style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:14}}>
                    {QUICK.map(ex=><button key={ex} onClick={()=>setInput(ex)} style={{padding:"8px 14px",borderRadius:20,border:`1px solid ${C.border}`,background:C.surface,color:C.textSub,fontSize:12,cursor:"pointer"}}>{ex}</button>)}
                  </div>
                  <button onClick={()=>setSingleManual(true)}
                    style={{width:"100%",padding:"12px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:13,cursor:"pointer"}}>
                    ✏️ 직접 입력하기
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ════════════════════ 묶음 입력 탭 ════════════════════ */}
      {inputTab==="group" && (
        <div style={{padding:"0 16px"}}>

          {groupStep==="done"&&(
            <div style={{textAlign:"center",padding:"60px 0"}}>
              <div style={{fontSize:56,marginBottom:16}}>✅</div>
              <p style={{color:C.income,fontSize:18,fontWeight:700,margin:"0 0 8px"}}>묶음 저장 완료!</p>
              <p style={{color:C.textMuted,fontSize:13,margin:0}}>내역 탭으로 이동합니다...</p>
            </div>
          )}

          {/* AI 파싱 결과 확인 */}
          {groupStep==="confirm"&&groupParsed&&(
            <div>
              <div style={{background:C.surface,borderRadius:16,padding:"18px",border:`1px solid ${C.border}`,marginBottom:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
                  <p style={{color:C.textMuted,fontSize:12,margin:0}}>묶음으로 파싱됐어요 · 수정 가능해요</p>
                </div>
                {/* 묶음명 */}
                <div style={{marginBottom:10}}>
                  <p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px"}}>묶음 이름</p>
                  <input value={groupParsed.group_name} onChange={e=>setGroupParsed(p=>({...p,group_name:e.target.value}))}
                    style={{width:"100%",background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 12px",color:C.text,fontSize:14,fontWeight:600,boxSizing:"border-box"}}/>
                </div>
                {/* 날짜 */}
                <div style={{marginBottom:14}}>
                  <p style={{color:C.textMuted,fontSize:11,margin:"0 0 4px"}}>날짜</p>
                  <input type="date" value={groupParsed.date||today()} onChange={e=>setGroupParsed(p=>({...p,date:e.target.value}))}
                    style={{background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 10px",color:C.text,fontSize:13}}/>
                </div>
                {/* 하위 항목 */}
                <p style={{color:C.textMuted,fontSize:11,margin:"0 0 8px",fontWeight:600}}>세부 항목</p>
                {groupParsed.children.map((child,i)=>(
                  <div key={i} style={{background:C.surfaceHigh,borderRadius:10,padding:"10px 12px",marginBottom:8}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                      <span style={{fontSize:16}}>{getCat(child.category,allCategories).icon}</span>
                      <input value={child.memo} onChange={e=>setGroupParsed(p=>({...p,children:p.children.map((c,j)=>j===i?{...c,memo:e.target.value}:c)}))}
                        style={{flex:1,background:C.surface,border:`1px solid ${C.border}`,borderRadius:7,padding:"6px 10px",color:C.text,fontSize:13,boxSizing:"border-box"}}/>
                      <button onClick={()=>setGroupParsed(p=>({...p,children:p.children.filter((_,j)=>j!==i)}))}
                        style={{padding:"6px 10px",borderRadius:7,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:12,cursor:"pointer"}}>✕</button>
                    </div>
                    <div style={{display:"flex",gap:8}}>
                      <div style={{flex:1}}>
                        <input type="text" value={fmt(child.amount)} onChange={e=>setGroupParsed(p=>({...p,children:p.children.map((c,j)=>j===i?{...c,amount:Number(e.target.value.replace(/,/g,""))}:c)}))}
                          style={{width:"100%",background:C.surface,border:`1px solid ${C.border}`,borderRadius:7,padding:"6px 10px",color:C.expense,fontSize:13,fontWeight:700,fontFamily:"'DM Mono',monospace",boxSizing:"border-box"}}/>
                      </div>
                      <select value={child.category} onChange={e=>setGroupParsed(p=>({...p,children:p.children.map((c,j)=>j===i?{...c,category:e.target.value}:c)}))}
                        style={{flex:1,background:C.surface,border:`1px solid ${C.border}`,borderRadius:7,padding:"6px 8px",color:C.text,fontSize:12,boxSizing:"border-box"}}>
                        {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
                <button onClick={()=>setGroupParsed(p=>({...p,children:[...p.children,{memo:"",amount:0,category:"기타"}]}))}
                  style={{width:"100%",padding:"8px",borderRadius:8,border:`1px dashed ${C.border}`,background:"transparent",color:C.textMuted,fontSize:12,cursor:"pointer",marginTop:4}}>
                  + 항목 추가
                </button>
                {/* 합계 */}
                <div style={{display:"flex",justifyContent:"flex-end",marginTop:12,paddingTop:12,borderTop:`1px solid ${C.border}`}}>
                  <span style={{color:C.textMuted,fontSize:13}}>합계 </span>
                  <span style={{color:C.expense,fontSize:16,fontWeight:700,fontFamily:"'DM Mono',monospace",marginLeft:8}}>
                    -{fmt(groupParsed.children.reduce((s,c)=>s+(Number(c.amount)||0),0))}원
                  </span>
                </div>
              </div>
              <div style={{display:"flex",gap:10}}>
                <button onClick={resetGroup} style={{flex:1,padding:"14px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:15,cursor:"pointer"}}>다시 입력</button>
                <button onClick={saveGroupParsed} style={{flex:2,padding:"14px",borderRadius:12,border:"none",background:C.accent,color:"#fff",fontSize:15,fontWeight:700,cursor:"pointer"}}>묶음 저장</button>
              </div>
            </div>
          )}

          {groupStep==="input"&&(
            <div>
              <input ref={groupFileRef} type="file" accept="image/*" onChange={handleGroupFileChange} style={{display:"none"}}/>

              {!groupManual?(
                <>
                  {/* 자연어 입력 */}
                  <div style={{background:C.surface,borderRadius:16,border:`1px solid ${isRecording?C.expense:C.border}`,marginBottom:14,transition:"border-color 0.2s"}}>
                    {isRecording&&(
                      <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 14px 0"}}>
                        <div style={{width:8,height:8,borderRadius:"50%",background:C.expense,animation:"pulse 1s ease-in-out infinite"}}/>
                        <span style={{color:C.expense,fontSize:12,fontWeight:600}}>녹음 중</span>
                        <span style={{color:C.textMuted,fontSize:12,fontFamily:"'DM Mono',monospace"}}>{fmtSec(recSeconds)}</span>
                      </div>
                    )}
                    <div style={{display:"flex",alignItems:"flex-end",gap:4,padding:"4px"}}>
                      <textarea value={groupInput} onChange={e=>setGroupInput(e.target.value)}
                        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();handleGroupTextParse();}}}
                        placeholder={"예) 제주여행 숙박 15만 렌트카 8만 식비 3만\n결혼식 축의금 10만 교통비 2만"} rows={3}
                        style={{flex:1,background:"transparent",border:"none",outline:"none",color:C.text,fontSize:15,resize:"none",padding:"10px 10px 10px 14px",fontFamily:"inherit",lineHeight:1.6}}/>
                      <button onClick={isRecording?stopRecording:()=>startRecording(setGroupInput)}
                        style={{width:42,height:42,borderRadius:12,border:`1px solid ${isRecording?"#FF4444":C.border}`,marginBottom:8,background:isRecording?"#FF4444":"transparent",color:isRecording?"#fff":C.textMuted,fontSize:18,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {isRecording?"⏹":"🎙"}
                      </button>
                      <button onClick={handleGroupTextParse} disabled={!groupInput.trim()||groupLoading}
                        style={{margin:"0 8px 8px 0",width:42,height:42,borderRadius:12,border:"none",background:groupInput.trim()?C.accent:C.border,color:"#fff",fontSize:18,cursor:groupInput.trim()?"pointer":"default",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {groupLoading?<div style={{width:16,height:16,border:"2px solid rgba(255,255,255,0.3)",borderTopColor:"#fff",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>:"↑"}
                      </button>
                    </div>
                  </div>

                  {/* 빠른 예시 */}
                  <p style={{color:C.textMuted,fontSize:12,margin:"0 0 8px"}}>예시</p>
                  <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:14}}>
                    {GROUP_QUICK.map(ex=>(
                      <button key={ex} onClick={()=>setGroupInput(ex)}
                        style={{padding:"9px 14px",borderRadius:12,border:`1px solid ${C.border}`,background:C.surface,color:C.textSub,fontSize:12,cursor:"pointer",textAlign:"left"}}>
                        {ex}
                      </button>
                    ))}
                  </div>

                  <div style={{background:C.surface,borderRadius:14,padding:"14px",border:`1px solid ${C.border}`,marginBottom:14}}>
                    <p style={{color:C.text,fontSize:12,fontWeight:600,margin:"0 0 6px"}}>📸 이미지로 묶음 입력</p>
                    <p style={{color:C.textMuted,fontSize:11,margin:"0 0 10px",lineHeight:1.6}}>여행 영수증이나 카드 내역 이미지를 올리면 자동으로 묶음으로 만들어 드려요</p>

                    {groupImgPreview?(
                      <div style={{borderRadius:10,overflow:"hidden",marginBottom:10,position:"relative"}}>
                        <img src={groupImgPreview} alt="" style={{width:"100%",maxHeight:160,objectFit:"contain",background:C.surfaceHigh,display:"block"}}/>
                        <button onClick={()=>{setGroupImgPreview(null);setGroupImgBase64(null);if(groupFileRef.current)groupFileRef.current.value="";}}
                          style={{position:"absolute",top:6,right:6,width:26,height:26,borderRadius:"50%",background:"rgba(0,0,0,0.6)",border:"none",color:"#fff",fontSize:13,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
                      </div>
                    ):null}

                    {groupImgPreview?(
                      <button onClick={handleGroupImageParse} disabled={groupLoading}
                        style={{width:"100%",padding:"11px",borderRadius:10,border:"none",background:groupLoading?C.border:C.accent,color:"#fff",fontSize:13,fontWeight:700,cursor:groupLoading?"default":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                        {groupLoading?<><div style={{width:14,height:14,border:"2px solid rgba(255,255,255,0.3)",borderTopColor:"#fff",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>{groupLoadMsg}</>:"🔍 묶음으로 분석하기"}
                      </button>
                    ):(
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                        <button onClick={()=>{if(groupFileRef.current){groupFileRef.current.setAttribute("capture","camera");groupFileRef.current.click();}}}
                          style={{padding:"10px",borderRadius:10,border:`1px dashed ${C.border}`,background:"transparent",color:C.textSub,fontSize:12,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                          📷 카메라
                        </button>
                        <button onClick={()=>{if(groupFileRef.current){groupFileRef.current.removeAttribute("capture");groupFileRef.current.click();}}}
                          style={{padding:"10px",borderRadius:10,border:`1px dashed ${C.border}`,background:"transparent",color:C.textSub,fontSize:12,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                          🖼️ 앨범
                        </button>
                      </div>
                    )}
                    {groupImgError&&<p style={{color:C.expense,fontSize:12,margin:"8px 0 0",textAlign:"center"}}>{groupImgError}</p>}
                  </div>

                  <button onClick={()=>setGroupManual(true)}
                    style={{width:"100%",padding:"12px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:13,cursor:"pointer"}}>
                    ✏️ 직접 입력하기
                  </button>
                </>
              ):(
                /* 직접 입력 */
                <div>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                    <p style={{color:C.text,fontSize:14,fontWeight:600,margin:0}}>직접 묶음 입력</p>
                    <button onClick={()=>setGroupManual(false)} style={{color:C.accent,fontSize:12,background:"transparent",border:"none",cursor:"pointer"}}>← AI 입력으로</button>
                  </div>
                  <div style={{marginBottom:10}}>
                    <p style={{color:C.textMuted,fontSize:11,margin:"0 0 5px"}}>묶음 이름</p>
                    <input value={manualName} onChange={e=>setManualName(e.target.value)} placeholder="예) 여름휴가여행"
                      style={{width:"100%",background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 14px",color:C.text,fontSize:14,boxSizing:"border-box"}}/>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr minmax(132px,1.1fr)",gap:8,marginBottom:14,overflow:"hidden"}}>
                    <div>
                      <p style={{color:C.textMuted,fontSize:11,margin:"0 0 5px"}}>카테고리</p>
                      <select value={manualCat} onChange={e=>{ setManualCat(e.target.value); setManualChildren(p=>p.map(c=>({...c,category:e.target.value}))); }}
                        style={{width:"100%",minWidth:0,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 12px",color:C.text,fontSize:13,boxSizing:"border-box"}}>
                        {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <p style={{color:C.textMuted,fontSize:11,margin:"0 0 5px"}}>날짜</p>
                      <input type="date" value={manualDate} onChange={e=>setManualDate(e.target.value)}
                        style={{width:"100%",minWidth:0,height:42,background:C.surfaceHigh,border:`1px solid ${C.border}`,borderRadius:10,padding:"0 8px",color:C.text,fontSize:13,boxSizing:"border-box",overflow:"hidden"}}/>
                    </div>
                  </div>
                  <p style={{color:C.textMuted,fontSize:11,margin:"0 0 8px",fontWeight:600}}>세부 항목</p>
                  {manualChildren.map((child,i)=>(
                    <div key={`child-${i}`} style={{background:C.surfaceHigh,borderRadius:12,padding:"12px",marginBottom:8}}>
                      <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:6,marginBottom:6,alignItems:"center"}}>
                        <input
                          value={child.memo}
                          onChange={e=>{
                            const val = e.target.value;
                            setManualChildren(p=>p.map((c,j)=>j===i?{...c,memo:val}:c));
                          }}
                          placeholder={`항목 ${i+1} 이름 (예: 숙박비)`}
                          style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 10px",color:C.text,fontSize:13,boxSizing:"border-box",width:"100%"}}
                        />
                        {manualChildren.length>1&&(
                          <button
                            onClick={()=>setManualChildren(p=>p.filter((_,j)=>j!==i))}
                            style={{padding:"7px 10px",borderRadius:8,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:12,cursor:"pointer",flexShrink:0}}>
                            ✕
                          </button>
                        )}
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                        <input
                          type="number"
                          value={child.amount}
                          onChange={e=>{
                            const val = e.target.value;
                            setManualChildren(p=>p.map((c,j)=>j===i?{...c,amount:val}:c));
                          }}
                          placeholder="금액"
                          style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 10px",color:C.expense,fontSize:13,fontWeight:600,boxSizing:"border-box",fontFamily:"'DM Mono',monospace",width:"100%"}}
                        />
                        <select
                          value={child.category}
                          onChange={e=>{
                            const val = e.target.value;
                            setManualChildren(p=>p.map((c,j)=>j===i?{...c,category:val}:c));
                          }}
                          style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:8,padding:"8px 10px",color:C.text,fontSize:12,boxSizing:"border-box",width:"100%"}}>
                          {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                  {manualChildren.some(c=>c.amount)&&(
                    <div style={{display:"flex",justifyContent:"flex-end",marginBottom:6}}>
                      <span style={{color:C.expense,fontSize:14,fontWeight:700,fontFamily:"'DM Mono',monospace"}}>{fmt(manualChildren.reduce((s,c)=>s+(Number(c.amount)||0),0))}원</span>
                    </div>
                  )}
                  <button onClick={()=>setManualChildren(p=>[...p,{id:"mc"+Date.now(),memo:"",amount:"",category:manualCat}])}
                    style={{width:"100%",padding:"10px",borderRadius:10,border:`1px dashed ${C.border}`,background:"transparent",color:C.textMuted,fontSize:13,cursor:"pointer",marginBottom:16}}>
                    + 항목 추가
                  </button>
                  <div style={{display:"flex",gap:10}}>
                    <button onClick={()=>setGroupManual(false)} style={{flex:1,padding:"14px",borderRadius:12,border:`1px solid ${C.border}`,background:"transparent",color:C.textMuted,fontSize:15,cursor:"pointer"}}>취소</button>
                    <button onClick={saveManualGroup} disabled={!manualName.trim()}
                      style={{flex:2,padding:"14px",borderRadius:12,border:"none",background:manualName.trim()?C.accent:C.border,color:"#fff",fontSize:15,fontWeight:700,cursor:manualName.trim()?"pointer":"default"}}>
                      묶음 저장
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <style>{`@keyframes spin{to{transform:rotate(360deg);}} @keyframes pulse{0%,100%{opacity:1;}50%{opacity:0.3;}}`}</style>
    </div>
  );
}
// ══════════════════════════════════════════════════════════════
// 통계 화면
// ══════════════════════════════════════════════════════════════
function StatsScreen() {
  const { transactions, budgets, allCategories } = useApp();
  const now = new Date();
  const [trendMode,    setTrendMode]    = useState("total");
  const [selectedCats, setSelectedCats] = useState([]);
  const [catDetail,    setCatDetail]    = useState(null); // null | 카테고리명

  // 데이터가 존재하는 연도 목록 (최신순)
  const availableYears = [...new Set(
    transactions.flatMap(t=>t.is_group?t.children:[t])
      .map(t=>t.date?.slice(0,4)).filter(Boolean)
  )].sort((a,b)=>b-a).map(Number);
  if (!availableYears.includes(now.getFullYear())) availableYears.unshift(now.getFullYear());

  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  const monthTx    = filterCurrentMonth(transactions);
  const summary    = calcSummary(monthTx);
  const catStats   = calcCategoryStats(monthTx, allCategories);
  const yearlyAvgRatios = calcYearlyAvgCategoryRatio(transactions, allCategories, selectedYear);
  const { fixed, variable } = calcFixedVariable(monthTx, allCategories);
  const yearlyTrend  = calcYearlyTrend(transactions, selectedYear);
  const categoryTrend = calcCategoryTrend(transactions, allCategories, selectedYear);
  const toggleCat = (n) => setSelectedCats(p=>p.includes(n)?p.filter(c=>c!==n):[...p,n]);

  // 카테고리 목록이 로드되면(또는 연도 변경 시) 상위 3개를 기본 선택
  useEffect(() => {
    setSelectedCats(categoryTrend.categories.slice(0,3));
  }, [categoryTrend.categories.join(","), selectedYear]);

  return (
    <div style={{ paddingBottom:110 }}>
      <div style={{ padding:"28px 20px 16px" }}>
        <p style={{ color:C.textMuted, fontSize:11, margin:0, letterSpacing:1, textTransform:"uppercase" }}></p>
        <h2 style={{ color:C.text, fontSize:20, margin:"4px 0 0", fontWeight:700 }}>통계</h2>
      </div>

      {/* 요약 */}
      <div style={{ margin:"0 16px 16px", display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8 }}>
        {[{label:"수입",value:summary.income,color:C.income},{label:"지출",value:summary.expense,color:C.expense},{label:"저축",value:summary.balance,color:C.accent}].map(s=>(
          <div key={s.label} style={{ background:C.surface, borderRadius:14, padding:"14px 12px", border:`1px solid ${C.border}`, textAlign:"center" }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>{s.label}</p>
            <p style={{ color:s.color, fontSize:12, fontWeight:700, margin:0, fontFamily:"'DM Mono',monospace" }}>{s.value>=10000?`${Math.round(s.value/10000)}만`:fmt(s.value)}</p>
          </div>
        ))}
      </div>

      {/* 월별 추이 */}
      <div style={{ margin:"0 16px 16px", background:C.surface, borderRadius:16, padding:"16px 18px", border:`1px solid ${C.border}` }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
          <div style={{ display:"flex", alignItems:"center", gap:6 }}>
            <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:0 }}>월별 추이</p>
            <select value={selectedYear} onChange={e=>setSelectedYear(Number(e.target.value))}
              style={{ background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:6, padding:"3px 6px", color:C.accent, fontSize:12, fontWeight:600, cursor:"pointer" }}>
              {availableYears.map(y => <option key={y} value={y}>{y}년</option>)}
            </select>
          </div>
          <div style={{ display:"flex", background:C.surfaceHigh, borderRadius:8, padding:3, gap:2 }}>
            {[{v:"total",label:"전체"},{v:"category",label:"카테고리"}].map(o=>(
              <button key={o.v} onClick={()=>{ setTrendMode(o.v); }}
                style={{ padding:"5px 12px", borderRadius:6, border:"none", background:trendMode===o.v?C.accent:"transparent", color:trendMode===o.v?"#fff":C.textMuted, fontSize:11, fontWeight:600, cursor:"pointer" }}>
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {trendMode==="total" ? (
          <div style={{ width:"100%", height:220, touchAction:"none" }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={yearlyTrend} margin={{ top:8, right:8, left:-12, bottom:0 }}>
                <defs>
                  <linearGradient id="gradIncome" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={C.income} stopOpacity={0.35}/>
                    <stop offset="95%" stopColor={C.income} stopOpacity={0.02}/>
                  </linearGradient>
                  <linearGradient id="gradExpense" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={C.expense} stopOpacity={0.35}/>
                    <stop offset="95%" stopColor={C.expense} stopOpacity={0.02}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false}/>
                <XAxis dataKey="month" tick={{ fontSize:11, fill:C.textMuted }} axisLine={{stroke:C.border}} tickLine={false}/>
                <YAxis tick={{ fontSize:10, fill:C.textMuted }} axisLine={false} tickLine={false}
                  tickFormatter={(v)=> v>=10000 ? `${Math.round(v/10000)}만` : v}/>
                <Tooltip formatter={(v)=>`${fmt(v)}원`}
                  contentStyle={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, fontSize:12 }}/>
                <Area type="monotone" dataKey="수입" stroke={C.income} fill="url(#gradIncome)" strokeWidth={2}/>
                <Area type="monotone" dataKey="지출" stroke={C.expense} fill="url(#gradExpense)" strokeWidth={2}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:14 }}>
              {categoryTrend.categories.map(name=>{
                const info = getCat(name, allCategories);
                return (
                  <button key={name} onClick={()=>toggleCat(name)}
                    style={{ padding:"4px 10px", borderRadius:20, border:`1px solid ${selectedCats.includes(name)?(info.color||C.accent):C.border}`, background:selectedCats.includes(name)?(info.color||C.accent)+"22":"transparent", color:selectedCats.includes(name)?(info.color||C.accent):C.textMuted, fontSize:11, cursor:"pointer" }}>
                    {info.icon} {name}
                  </button>
                );
              })}
            </div>
            <div style={{ width:"100%", height:220, touchAction:"none" }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={categoryTrend.data} margin={{ top:8, right:8, left:-12, bottom:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false}/>
                  <XAxis dataKey="month" tick={{ fontSize:11, fill:C.textMuted }} axisLine={{stroke:C.border}} tickLine={false}/>
                  <YAxis tick={{ fontSize:10, fill:C.textMuted }} axisLine={false} tickLine={false}
                    tickFormatter={(v)=> v>=10000 ? `${Math.round(v/10000)}만` : v}/>
                  <Tooltip formatter={(v)=>`${fmt(v)}원`}
                    contentStyle={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, fontSize:12 }}/>
                  {categoryTrend.categories.filter(c=>selectedCats.includes(c)).map(name=>{
                    const info = getCat(name, allCategories);
                    return <Line key={name} type="monotone" dataKey={name} stroke={info.color||C.accent} strokeWidth={2} dot={{r:3}}/>;
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* 카테고리별 지출 */}
      <div style={{ margin:"0 16px 16px", background:C.surface, borderRadius:16, padding:"16px 18px", border:`1px solid ${C.border}` }}>
        <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:"0 0 14px" }}>카테고리별 지출</p>
        {catStats.length===0
          ? <p style={{ color:C.textMuted, fontSize:13, textAlign:"center", margin:"16px 0" }}>아직 지출 내역이 없어요</p>
          : catStats.map(s=>{
            const cat = getCat(s.category, allCategories);
            const catBudget = budgets.categories[s.category];
            const bPct   = catBudget ? Math.round((s.amount/catBudget)*100) : null;
            const bOver  = bPct !== null && bPct >= 100;
            const bWarn  = bPct !== null && bPct >= 80 && !bOver;
            const barCol = bOver ? C.expense : bWarn ? "#E67E22" : cat.color||C.accent;
            const avgRatio = yearlyAvgRatios[s.category];
            const showMarker = !catBudget && avgRatio !== undefined;
            const diff = showMarker ? Math.round((s.ratio - avgRatio)*10)/10 : null;
            return (
              <div key={s.category} onClick={()=>setCatDetail(s.category)}
                style={{ marginBottom:13, cursor:"pointer" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:5 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                    <div style={{ width:26, height:26, borderRadius:7, background:(cat.color||C.accent)+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:13 }}>
                      {cat.icon}
                    </div>
                    <span style={{ color:C.textSub, fontSize:12 }}>{s.category}</span>
                    {bOver && <span style={{ background:C.expense, color:"#fff", fontSize:9, fontWeight:700, padding:"1px 6px", borderRadius:8 }}>초과</span>}
                    {bWarn && <span style={{ background:"#E67E22", color:"#fff", fontSize:9, fontWeight:700, padding:"1px 6px", borderRadius:8 }}>주의</span>}
                    <span style={{ color:C.textMuted, fontSize:11 }}>›</span>
                  </div>
                  <div style={{ textAlign:"right" }}>
                    <span style={{ color:C.text, fontSize:12, fontWeight:600, fontFamily:"'DM Mono',monospace" }}>{fmt(s.amount)}원</span>
                    {catBudget > 0 && <span style={{ color:C.textMuted, fontSize:10, marginLeft:4 }}>/ {fmt(catBudget)}원</span>}
                  </div>
                </div>
                <div style={{ position:"relative", height:5, background:C.border, borderRadius:4, overflow:"visible" }}>
                  <div style={{ height:"100%", width:`${catBudget ? Math.min(bPct,100) : s.ratio}%`, borderRadius:4, background:barCol, opacity:0.8, transition:"width 0.4s" }} />
                  {showMarker && (
                    <div style={{ position:"absolute", top:-2, left:`${Math.min(avgRatio,100)}%`, width:2, height:9, background:C.textSub, borderRadius:1, transform:"translateX(-1px)" }} />
                  )}
                </div>
                {catBudget > 0 ? (
                  <div style={{ display:"flex", justifyContent:"flex-end", marginTop:3 }}>
                    <span style={{ color:bOver?C.expense:bWarn?"#E67E22":C.textMuted, fontSize:10 }}>{bPct}% 사용</span>
                  </div>
                ) : showMarker && (
                  <div style={{ display:"flex", justifyContent:"space-between", marginTop:3 }}>
                    <span style={{ color:C.textMuted, fontSize:10 }}>이번달 {s.ratio}% · 연평균 {Math.round(avgRatio)}%</span>
                    {diff !== 0 && (
                      <span style={{ color: diff>0 ? C.expense : C.income, fontSize:10, fontWeight:600 }}>
                        {diff>0?"▲":"▼"}{Math.abs(diff)}%p
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        }
      </div>

      {/* 카테고리 상세 드릴다운 바텀시트 */}
      {catDetail && (() => {
        const detailCat = getCat(catDetail, allCategories);
        // 올해 1월~현재월 월별 해당 카테고리 지출 집계
        const curMonth = selectedYear===now.getFullYear() ? now.getMonth()+1 : 12;
        const flatAll = transactions.flatMap(t=>t.is_group?t.children:[t]).filter(t=>t.type==="expense" && getCat(t.category,allCategories).name===catDetail);
        const monthly = [];
        for (let m=1; m<=curMonth; m++) {
          const ym = `${selectedYear}-${String(m).padStart(2,"0")}`;
          const amt = flatAll.filter(t=>t.date?.startsWith(ym)).reduce((s,t)=>s+t.amount,0);
          monthly.push({ month:`${m}월`, amount:amt });
        }
        const maxAmt = Math.max(...monthly.map(m=>m.amount), 1);
        const yearTotal = flatAll.filter(t=>t.date?.startsWith(String(selectedYear))).reduce((s,t)=>s+t.amount,0);
        // 올해 전체 거래 월별 그룹핑 (최신월 먼저)
        const yearItems = flatAll.filter(t=>t.date?.startsWith(String(selectedYear))).sort((a,b)=>b.date.localeCompare(a.date));
        const monthGroupsDetail = {};
        yearItems.forEach(t=>{
          const ym = t.date.slice(0,7);
          if (!monthGroupsDetail[ym]) monthGroupsDetail[ym] = [];
          monthGroupsDetail[ym].push(t);
        });
        const sortedYm = Object.keys(monthGroupsDetail).sort((a,b)=>b.localeCompare(a));

        return (
          <div style={{ position:"fixed", inset:0, zIndex:300, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}
            onClick={()=>setCatDetail(null)}>
            <div style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.35)" }} />
            <div onClick={e=>e.stopPropagation()}
              style={{ background:C.surface, borderRadius:"20px 20px 0 0", maxHeight:"82vh", display:"flex", flexDirection:"column",
                border:`1px solid ${C.border}`, position:"relative" }}>
              {/* 핸들 */}
              <div style={{ display:"flex", justifyContent:"center", padding:"12px 0 0" }}>
                <div style={{ width:36, height:4, borderRadius:2, background:C.border }} />
              </div>
              {/* 헤더 */}
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 20px 14px" }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <div style={{ width:38, height:38, borderRadius:11, background:(detailCat.color||C.accent)+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:20 }}>
                    {detailCat.icon}
                  </div>
                  <div>
                    <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:0 }}>{catDetail}</p>
                    <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{selectedYear}년 누적 · {yearItems.length}건</p>
                  </div>
                </div>
                <p style={{ color:C.expense, fontSize:18, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace" }}>
                  {fmt(yearTotal)}원
                </p>
              </div>
              <div style={{ height:1, background:C.border, margin:"0 20px" }} />

              <div style={{ overflowY:"auto", flex:1 }}>
                {/* 월별 추이 미니 바차트 */}
                <div style={{ padding:"16px 20px 8px" }}>
                  <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 10px", fontWeight:600 }}>월별 추이</p>
                  <div style={{ display:"flex", alignItems:"flex-end", gap:6, height:70 }}>
                    {monthly.map(m=>(
                      <div key={m.month} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
                        <div style={{ width:"100%", height:50, display:"flex", alignItems:"flex-end" }}>
                          <div style={{ width:"100%", height:`${Math.max((m.amount/maxAmt)*100,2)}%`, borderRadius:3,
                            background: detailCat.color||C.accent, opacity: m.amount>0?0.85:0.2 }} />
                        </div>
                        <span style={{ color:C.textMuted, fontSize:9 }}>{m.month.replace("월","")}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ height:1, background:C.border, margin:"12px 20px" }} />

                {/* 올해 전체 거래 목록 (월별 그룹) */}
                <div style={{ padding:"4px 20px 8px" }}>
                  <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px", fontWeight:600 }}>{selectedYear}년 전체 내역</p>
                </div>
                {yearItems.length===0
                  ? <p style={{ color:C.textMuted, fontSize:14, textAlign:"center", padding:"32px 0" }}>항목이 없어요</p>
                  : sortedYm.map(ym=>{
                    const items = monthGroupsDetail[ym];
                    const monthTotal = items.reduce((s,t)=>s+t.amount,0);
                    const monthLabel = `${Number(ym.slice(5))}월`;
                    return (
                      <div key={ym}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 20px", background:C.surfaceHigh }}>
                          <span style={{ color:C.text, fontSize:12, fontWeight:700 }}>{monthLabel}</span>
                          <span style={{ color:C.textMuted, fontSize:11 }}>{fmt(monthTotal)}원 · {items.length}건</span>
                        </div>
                        {items.map((tx,i)=>(
                          <div key={tx.id||i} style={{ display:"flex", alignItems:"center", padding:"11px 20px", borderBottom:`1px solid ${C.border}` }}>
                            <div style={{ flex:1, minWidth:0 }}>
                              <p style={{ color:C.text, fontSize:13, fontWeight:500, margin:"0 0 2px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{tx.memo}</p>
                              <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{fmtDate(tx.date)}</p>
                            </div>
                            <span style={{ color:C.expense, fontSize:13, fontWeight:700, fontFamily:"'DM Mono',monospace", flexShrink:0, marginLeft:8 }}>
                              -{fmt(tx.amount)}원
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })
                }
                <div style={{ height:32 }} />
              </div>
            </div>
          </div>
        );
      })()}

      {/* 고정비 vs 변동비 */}
      <div style={{ margin:"0 16px 16px", background:C.surface, borderRadius:16, padding:"16px 18px", border:`1px solid ${C.border}` }}>
        <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:"0 0 12px" }}>고정비 vs 변동비</p>
        {[{label:"변동비",amount:variable,color:C.variable},{label:"고정비",amount:fixed,color:C.fixed}].map(b=>{
          const total = fixed+variable||1;
          const ratio = Math.round((b.amount/total)*100);
          return (
            <div key={b.label} style={{ marginBottom:10 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                <span style={{ color:C.textSub, fontSize:12 }}>{b.label}</span>
                <span style={{ color:b.color, fontSize:12, fontWeight:700, fontFamily:"'DM Mono',monospace" }}>{fmt(b.amount)}원 <span style={{ color:C.textMuted, fontWeight:400 }}>({ratio}%)</span></span>
              </div>
              <div style={{ height:7, background:C.border, borderRadius:4, overflow:"hidden" }}>
                <div style={{ width:`${ratio}%`, height:"100%", borderRadius:4, background:b.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// 정기 지출 화면
// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════
// 설정 화면 (카테고리 관리 + 정기 지출)
// ══════════════════════════════════════════════════════════════
const INIT_CATEGORIES = {
  expense: [
    { id:"cg1", name:"고정비", icon:"📌", color:"#4B78C0", isParent:true, children:[
      { id:"c1", name:"월세/관리비", icon:"🏠", color:"#4B78C0" },
      { id:"c2", name:"보험",        icon:"🛡️", color:"#4B78C0" },
      { id:"c3", name:"구독서비스",  icon:"📱", color:"#4B78C0" },
      { id:"c4", name:"통신비",      icon:"📡", color:"#4B78C0" },
      { id:"c5", name:"교육",        icon:"📚", color:"#4B78C0" },
    ]},
    { id:"cg2", name:"변동비", icon:"🔄", color:"#E05C2A", isParent:true, children:[
      { id:"c6",  name:"식비",      icon:"🍚", color:"#E05C2A" },
      { id:"c7",  name:"교통",      icon:"🚌", color:"#E05C2A" },
      { id:"c8",  name:"쇼핑",      icon:"🛍️", color:"#E05C2A" },
      { id:"c9",  name:"의료/건강", icon:"💊", color:"#E05C2A" },
      { id:"c10", name:"생활/마트", icon:"🏪", color:"#E05C2A" },
      { id:"c11", name:"문화/여가", icon:"🎬", color:"#E05C2A" },
      { id:"c12", name:"여행",      icon:"✈️", color:"#E05C2A" },
      { id:"c13", name:"기타",      icon:"📦", color:"#9CA3AF" },
    ]},
  ],
  income: [
    { id:"cg3", name:"수입", icon:"💰", color:"#2DA870", isParent:true, children:[
      { id:"c14", name:"월급",    icon:"💴", color:"#2DA870" },
      { id:"c15", name:"부수입",  icon:"📈", color:"#2DA870" },
      { id:"c16", name:"용돈",    icon:"🎁", color:"#2DA870" },
      { id:"c17", name:"기타수입",icon:"💡", color:"#2DA870" },
    ]},
  ],
};

const ICON_OPTIONS = ["🍚","🚌","🛍️","💊","🏪","🎬","✈️","🏠","📱","💴","📈","🎁","💡","📦","☕","🐶","💪","🎮","📚","🚗","⚡","🛡️","📡","🎵","🏋️","🍕","🏖️","💐","🎂","🔑"];
const COLOR_OPTIONS = ["#4B78C0","#E05C2A","#2DA870","#9B59B6","#E67E22","#E74C3C","#1ABC9C","#F39C12","#3498DB","#9CA3AF"];

// ── AI 규칙 탭 ────────────────────────────────────────────────
function AIRulesTab() {
  const { token, profile } = useApp();
  const [rules, setRules] = useState([]);
  const [familyData, setFamilyData] = useState(null);
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("expense");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!profile?.family_id || !token) return;
      const famList = await sb.select("families", `id=eq.${profile.family_id}`, token);
      if (famList?.length) {
        setFamilyData(famList[0]);
        setRules(famList[0].ai_rules || []);
      }
      setLoading(false);
    };
    load();
  }, [profile?.family_id, token]);

  const handleAdd = async () => {
    if (!keyword.trim() || !category.trim()) return;
    const newRule = { keyword: keyword.trim(), category: category.trim(), type };
    const newRules = [...rules, newRule];
    setSaving(true);
    try {
      await sb.update("families", { ai_rules: newRules }, { id: familyData.id }, token);
      setRules(newRules);
      setKeyword(""); setCategory(""); setType("expense");
    } catch(e) { alert(e.message); }
    setSaving(false);
  };

  const handleDelete = async (idx) => {
    const newRules = rules.filter((_,i) => i !== idx);
    setSaving(true);
    try {
      await sb.update("families", { ai_rules: newRules }, { id: familyData.id }, token);
      setRules(newRules);
    } catch(e) { alert(e.message); }
    setSaving(false);
  };

  if (loading) return <div style={{ padding:32, textAlign:"center", color:C.textMuted }}>불러오는 중...</div>;

  return (
    <div style={{ padding:"16px" }}>
      <div style={{ background:C.surface, borderRadius:16, border:`1px solid ${C.border}`, padding:"16px", marginBottom:12 }}>
        <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 12px", fontWeight:600, textTransform:"uppercase", letterSpacing:0.8 }}>AI 규칙 추가</p>
        <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 12px", lineHeight:1.6 }}>특정 키워드가 입력되면 카테고리를 자동으로 지정해요.</p>
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          <div>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>키워드</p>
            <input value={keyword} onChange={e=>setKeyword(e.target.value)} placeholder="예) 다이소, GS25"
              style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
          </div>
          <div>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>카테고리</p>
            <input value={category} onChange={e=>setCategory(e.target.value)} placeholder="예) 쇼핑, 식비"
              style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
          </div>
          <div>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px" }}>유형</p>
            <div style={{ display:"flex", gap:8 }}>
              {["expense","income"].map(t=>(
                <button key={t} onClick={()=>setType(t)}
                  style={{ flex:1, padding:"10px", borderRadius:8, border:`1px solid ${type===t?C.accent:C.border}`, background:type===t?C.accentSoft:"transparent", color:type===t?C.accent:C.textMuted, fontSize:13, fontWeight:type===t?700:400, cursor:"pointer" }}>
                  {t==="expense"?"💸 지출":"💰 수입"}
                </button>
              ))}
            </div>
          </div>
          <button onClick={handleAdd} disabled={saving || !keyword.trim() || !category.trim()}
            style={{ padding:"12px", borderRadius:10, border:"none", background:C.accent, color:"#fff", fontSize:14, fontWeight:700, cursor:"pointer", marginTop:4 }}>
            {saving ? "저장 중..." : "+ 규칙 추가"}
          </button>
        </div>
      </div>

      {rules.length > 0 && (
        <div style={{ background:C.surface, borderRadius:16, border:`1px solid ${C.border}`, padding:"16px" }}>
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 12px", fontWeight:600, textTransform:"uppercase", letterSpacing:0.8 }}>등록된 규칙 ({rules.length})</p>
          {rules.map((r,i) => (
            <div key={i} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"10px 0", borderBottom:i<rules.length-1?`1px solid ${C.border}`:"none" }}>
              <div>
                <span style={{ color:C.text, fontSize:14, fontWeight:600 }}>{r.keyword}</span>
                <span style={{ color:C.textMuted, fontSize:12, margin:"0 8px" }}>→</span>
                <span style={{ color:C.accent, fontSize:13 }}>{r.category}</span>
                <span style={{ color:C.textMuted, fontSize:11, marginLeft:6 }}>{r.type==="income"?"수입":"지출"}</span>
              </div>
              <button onClick={()=>handleDelete(i)} disabled={saving}
                style={{ padding:"4px 10px", borderRadius:6, border:`1px solid ${C.border}`, background:"transparent", color:C.expense, fontSize:12, cursor:"pointer" }}>
                삭제
              </button>
            </div>
          ))}
        </div>
      )}

      {rules.length === 0 && (
        <div style={{ textAlign:"center", padding:"32px 0", color:C.textMuted, fontSize:13 }}>
          등록된 규칙이 없어요.<br/>자주 쓰는 가맹점 규칙을 추가해보세요!
        </div>
      )}
    </div>
  );
}

// ── 정기지출 항목 (설정 화면용) ─────────────────────────────
function RecRow({ item, expandedId, recEditForm, setRecEditForm, monthLabel, ICONS_REC, startRecEdit, saveRecEdit, toggleActive, deleteRec, setExpandedId, allCategories }) {
  const isExp = expandedId===item.id;
  const STATUS_MAP = { registered:{label:"등록완료",color:C.income}, pending_date:{label:"자동예정",color:C.accent}, need_input:{label:"금액확인필요",color:C.expense}, inactive:{label:"비활성",color:C.textMuted} };
  const statusInfo = STATUS_MAP[item.status] || STATUS_MAP.inactive;
  return (
    <div style={{ borderBottom:`1px solid ${C.border}` }}>
      <div onClick={()=>startRecEdit(item)} style={{ padding:"14px 16px", display:"flex", alignItems:"center", gap:12, opacity:item.is_active?1:0.5, cursor:"pointer", background:isExp?C.accentSoft:"transparent" }}>
        <div style={{ width:38, height:38, borderRadius:10, background:C.surfaceHigh, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>{item.icon}</div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:3 }}>
            <span style={{ color:C.text, fontSize:14, fontWeight:500 }}>{item.name}</span>
            <Tag color={statusInfo.color}>{statusInfo.label}</Tag>
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <span style={{ color:C.textMuted, fontSize:11 }}>매달 {item.day_of_month}일</span>
            {item.amount_type==="variable" && <span style={{ color:C.textMuted, fontSize:11 }}>· 지난달 {fmt(item.last_amount||0)}원</span>}
          </div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          {item.amount_type==="fixed" ? <span style={{ color:C.expense, fontSize:14, fontWeight:700, fontFamily:"'DM Mono',monospace" }}>{fmt(item.amount)}원</span> : <span style={{ color:C.textMuted, fontSize:13 }}>변동</span>}
          <span style={{ color:C.textMuted, fontSize:16, transition:"transform 0.2s", display:"inline-block", transform:isExp?"rotate(90deg)":"rotate(0deg)" }}>›</span>
        </div>
      </div>
      {isExp && (
        <div onClick={e=>e.stopPropagation()} style={{ background:C.surfaceHigh, padding:"14px 16px 16px", borderTop:`1px solid ${C.border}` }}>
          <p style={{ color:C.accent, fontSize:11, fontWeight:600, margin:"0 0 12px" }}>✏️ {monthLabel} 반영 기준으로 수정</p>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 6px" }}>아이콘</p>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
              {ICONS_REC.map(ic=><button key={ic} onClick={()=>setRecEditForm(f=>({...f,icon:ic}))} style={{ width:34, height:34, borderRadius:8, border:`1px solid ${recEditForm.icon===ic?C.accent:C.border}`, background:recEditForm.icon===ic?C.accentSoft:C.surface, fontSize:16, cursor:"pointer" }}>{ic}</button>)}
            </div>
          </div>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>항목명</p>
            <input value={recEditForm.name} onChange={e=>setRecEditForm(f=>({...f,name:e.target.value}))} style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
          </div>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>금액 유형</p>
            <div style={{ display:"flex", gap:6 }}>
              {[{v:"fixed",label:"고정"},{v:"variable",label:"변동"}].map(o=>(
                <button key={o.v} onClick={()=>setRecEditForm(f=>({...f,amount_type:o.v}))} style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${recEditForm.amount_type===o.v?C.accent:C.border}`, background:recEditForm.amount_type===o.v?C.accentSoft:"transparent", color:recEditForm.amount_type===o.v?C.accent:C.textMuted, fontSize:12, cursor:"pointer" }}>{o.label}</button>
              ))}
            </div>
          </div>
          <div style={{ marginBottom:10 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>카테고리</p>
            <select value={recEditForm.category} onChange={e=>setRecEditForm(f=>({...f,category:e.target.value}))}
              style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:14, boxSizing:"border-box" }}>
              <option value="">선택안함</option>
              {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
            </select>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:8, marginBottom:14 }}>
            <div>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>{recEditForm.amount_type==="fixed"?"금액":"지난달 금액"}</p>
              <input type="number" value={recEditForm.amount} onChange={e=>setRecEditForm(f=>({...f,amount:e.target.value}))} placeholder="0" style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:14, boxSizing:"border-box", fontFamily:"'DM Mono',monospace" }} />
            </div>
            <div>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>결제일</p>
              <div style={{ display:"flex", alignItems:"center", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px" }}>
                <input type="number" min="1" max="31" value={recEditForm.day_of_month} onChange={e=>setRecEditForm(f=>({...f,day_of_month:e.target.value}))} style={{ width:"100%", background:"transparent", border:"none", outline:"none", color:C.text, fontSize:14, fontFamily:"'DM Mono',monospace" }} />
                <span style={{ color:C.textMuted, fontSize:12 }}>일</span>
              </div>
            </div>
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <button onClick={e=>{e.stopPropagation();toggleActive(item.id);setExpandedId(null);}} style={{ padding:"9px 14px", borderRadius:9, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, cursor:"pointer" }}>{item.is_active?"비활성화":"활성화"}</button>
            <button onClick={e=>{e.stopPropagation(); if(window.confirm(`"${item.name}" 항목을 삭제할까요?`)) deleteRec(item.id);}} style={{ padding:"9px 12px", borderRadius:9, border:`1px solid ${C.expense}44`, background:"transparent", color:C.expense, fontSize:12, cursor:"pointer" }}>삭제</button>
            <button onClick={e=>{e.stopPropagation();setExpandedId(null);}} style={{ flex:1, padding:"9px", borderRadius:9, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>취소</button>
            <button onClick={e=>{e.stopPropagation();saveRecEdit(item.id);}} style={{ flex:2, padding:"9px", borderRadius:9, border:"none", background:C.accent, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>저장</button>
          </div>
        </div>
      )}
    </div>
  );
}


function SettingsScreen() {
  const { recurring, setRecurring, addTransactions, transactions, setTransactions, budgets, setBudgets, profile, token, allCategories } = useApp();
  const [settingTab, setSettingTab] = useState("recurring");
  const [categories, setCategories] = useState(INIT_CATEGORIES);
  const [catLoading, setCatLoading] = useState(true);

  // DB에서 카테고리 로드 → INIT_CATEGORIES와 동일한 트리 구조로 변환
  useEffect(() => {
    const loadCategories = async () => {
      const tok = localStorage.getItem("sb_token");
      const fid = profile?.family_id;
      if (!tok || !fid) { setCatLoading(false); return; }
      try {
        const rows = await sb.select("categories", `family_id=eq.${fid}&order=sort_order.asc`, tok);
        if (!rows?.length) { setCatLoading(false); return; }

        const parents = rows.filter(r => r.is_parent);
        const buildTree = (type) => parents
          .filter(p => p.type === type)
          .map(p => ({
            id: p.id, name: p.name, icon: p.icon, color: p.color, isParent: true,
            children: rows
              .filter(c => !c.is_parent && c.parent_id === p.id)
              .sort((a,b) => (a.sort_order||0)-(b.sort_order||0))
              .map(c => ({ id: c.id, name: c.name, icon: c.icon, color: c.color })),
          }));

        setCategories({ expense: buildTree("expense"), income: buildTree("income") });
      } catch(e) {
        console.log("카테고리 로드 실패, 기본값 사용:", e.message);
      }
      setCatLoading(false);
    };
    loadCategories();
  }, [profile?.family_id]);

  // 카테고리 관리 state
  const [catType,       setCatType]       = useState("expense");
  const [editingCat,    setEditingCat]    = useState(null);
  const [editForm,      setEditForm]      = useState({ name:"", icon:"📦", color:"#9CA3AF" });
  const [addingTo,      setAddingTo]      = useState(null);
  const [newCatForm,    setNewCatForm]    = useState({ name:"", icon:"📦", color:"#9CA3AF" });
  // 삭제 관련 — 이전할 카테고리 선택
  const [deleteConfirm, setDeleteConfirm] = useState(null); // {groupId, catId, name, oldName}
  const [migrateTo,     setMigrateTo]     = useState("기타"); // 이전 대상 카테고리명

  // 수정 저장 — 이름 변경 시 기존 거래도 자동 반영
  const saveCatEdit = async () => {
    // 현재 편집 중인 카테고리의 원래 이름 찾기
    let origName = "";
    categories[catType].forEach(g => {
      if (g.id === editingCat?.groupId) {
        const found = g.children.find(c => c.id === editingCat?.catId);
        if (found) origName = found.name;
      }
    });

    // 1) categories state 업데이트
    setCategories(prev => {
      const groups = prev[catType].map(g => {
        if (g.id !== editingCat.groupId) return g;
        return { ...g, children: g.children.map(c =>
          c.id === editingCat.catId ? { ...c, ...editForm } : c
        )};
      });
      return { ...prev, [catType]: groups };
    });

    // 2) 이름이 바뀐 경우 → 기존 거래 category 자동 반영 (로컬 + DB)
    if (origName && origName !== editForm.name) {
      setTransactions(prev => prev.map(tx => {
        if (tx.is_group) {
          return {
            ...tx,
            category: tx.category === origName ? editForm.name : tx.category,
            children: tx.children.map(c => c.category === origName ? { ...c, category: editForm.name } : c),
          };
        }
        return tx.category === origName ? { ...tx, category: editForm.name } : tx;
      }));

      const tok = localStorage.getItem("sb_token");
      const fid = profile?.family_id;
      if (tok && fid) {
        try {
          await sb.update("transactions", { category: editForm.name }, { category: origName, family_id: fid }, tok);
        } catch(e) { console.log("거래 카테고리명 동기화 실패:", e.message); }
      }
    }

    // 3) DB 카테고리 업데이트
    const tok = localStorage.getItem("sb_token");
    if (tok && editingCat?.catId) {
      try {
        await sb.update("categories", { name: editForm.name, icon: editForm.icon, color: editForm.color }, { id: editingCat.catId }, tok);
      } catch(e) { console.log("카테고리 수정 DB 반영 실패:", e.message); }
    }

    setEditingCat(null);
  };

  // 삭제 — 이전 카테고리 선택 후 일괄 변경
  const execDelete = async () => {
    const { groupId, catId, oldName } = deleteConfirm;

    // 1) 기존 거래 일괄 이전 (로컬 + DB)
    setTransactions(prev => prev.map(tx => {
      if (tx.is_group) {
        return {
          ...tx,
          category: tx.category === oldName ? migrateTo : tx.category,
          children: tx.children.map(c => c.category === oldName ? { ...c, category: migrateTo } : c),
        };
      }
      return tx.category === oldName ? { ...tx, category: migrateTo } : tx;
    }));

    const tok = localStorage.getItem("sb_token");
    const fid = profile?.family_id;
    if (tok && fid) {
      try {
        await sb.update("transactions", { category: migrateTo }, { category: oldName, family_id: fid }, tok);
      } catch(e) { console.log("거래 이전 DB 반영 실패:", e.message); }
    }

    // 2) 카테고리 목록에서 제거 (로컬 + DB)
    setCategories(prev => {
      const groups = prev[catType].map(g => {
        if (g.id !== groupId) return g;
        return { ...g, children: g.children.filter(c => c.id !== catId) };
      });
      return { ...prev, [catType]: groups };
    });

    if (tok && catId) {
      try {
        await sb.delete("categories", { id: catId }, tok);
      } catch(e) { console.log("카테고리 삭제 DB 반영 실패:", e.message); }
    }

    setDeleteConfirm(null);
    setEditingCat(null);
    setMigrateTo("기타");
  };

  // 카테고리 추가
  const addCat = async (groupId) => {
    if (!newCatForm.name.trim()) return;
    const tok = localStorage.getItem("sb_token");
    const fid = profile?.family_id;
    let newId = "c"+Date.now();

    if (tok && fid) {
      try {
        const group = categories[catType].find(g => g.id === groupId);
        const nextOrder = (group?.children.length || 0) + 1;
        const inserted = await sb.insert("categories", {
          family_id: fid, parent_id: groupId, is_parent: false,
          name: newCatForm.name, type: catType,
          icon: newCatForm.icon, color: newCatForm.color,
          is_active: true, sort_order: nextOrder,
        }, tok);
        if (inserted?.[0]?.id) newId = inserted[0].id;
      } catch(e) { console.log("카테고리 추가 DB 반영 실패:", e.message); }
    }

    setCategories(prev => {
      const groups = prev[catType].map(g => {
        if (g.id !== groupId) return g;
        return { ...g, children: [...g.children, { id:newId, ...newCatForm }] };
      });
      return { ...prev, [catType]: groups };
    });
    setAddingTo(null);
    setNewCatForm({ name:"", icon:"📦", color:"#9CA3AF" });
  };

  // 이전 가능한 카테고리 목록 (삭제 대상 제외)
  const getMigrateOptions = () => {
    const allCats = categories[catType].flatMap(g => g.children);
    return allCats.filter(c => c.id !== deleteConfirm?.catId).map(c => c.name);
  };

  // 삭제 대상 카테고리 사용 거래 수
  const getAffectedCount = (catName) =>
    transactions.flatMap(t => t.is_group ? t.children : [t]).filter(t => t.category === catName).length;

  // ── 정기지출 관련 (RecurringScreen에서 이동) ──────────────────
  const now2 = new Date();
  const monthLabel = `${now2.getFullYear()}년 ${now2.getMonth()+1}월`;
  const [showAdd,      setShowAdd]      = useState(false);
  const [addConfirm,   setAddConfirm]   = useState(false);
  const [confirmItem,  setConfirmItem]  = useState(null);
  const [confirmAmt,   setConfirmAmt]   = useState("");
  const [expandedId,   setExpandedId]   = useState(null);
  const [recEditForm,  setRecEditForm]  = useState({});
  const ICONS_REC = ["📺","▶️","📱","🏠","⚡","💪","🛡️","🚗","📚","🎮","☕","🐶"];
  const pendingItems  = recurring.filter(i=>i.is_active && i.status==="need_input");
  const activeItems   = recurring.filter(i=>i.is_active && i.status!=="need_input");
  const inactiveItems = recurring.filter(i=>!i.is_active);
  const totalFixed    = recurring.filter(i=>i.is_active && i.amount_type==="fixed").reduce((s,i)=>s+(i.amount||0),0);
  const startRecEdit  = (item) => {
    if (expandedId===item.id) { setExpandedId(null); return; }
    setExpandedId(item.id);
    setRecEditForm({ name:item.name, amount:item.amount||item.last_amount||"", day_of_month:item.day_of_month, amount_type:item.amount_type, icon:item.icon, category:item.category||"" });
  };
  const saveRecEdit = (id) => {
    const updated = { name:recEditForm.name, day_of_month:Number(recEditForm.day_of_month), amount_type:recEditForm.amount_type, icon:recEditForm.icon, category:recEditForm.category,
      amount:recEditForm.amount_type==="fixed"?Number(recEditForm.amount):null };
    setRecurring(prev=>prev.map(i=>i.id!==id?i:{ ...i, ...updated,
      last_amount:recEditForm.amount_type==="variable"?Number(recEditForm.amount):i.last_amount }));
    setExpandedId(null);

    const tok = localStorage.getItem("sb_token");
    if (tok) {
      const dbUpdate = {...updated};
      if (recEditForm.amount_type==="variable") dbUpdate.last_amount = Number(recEditForm.amount);
      sb.update("recurring_transactions", dbUpdate, { id }, tok).catch(e=>console.log("정기지출 수정 DB 반영 실패:", e.message));
    }
  };
  const toggleActive = (id) => {
    let newActive, newStatus;
    setRecurring(prev=>prev.map(i=>{
      if (i.id!==id) return i;
      newActive = !i.is_active;
      newStatus = i.is_active ? "inactive" : (i.amount_type==="variable" ? "need_input" : "pending_date");
      return {...i, is_active:newActive, status:newStatus};
    }));
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      sb.update("recurring_transactions", { is_active:newActive, status:newStatus }, { id }, tok).catch(e=>console.log("정기지출 토글 DB 반영 실패:", e.message));
    }
  };
  const submitConfirm = () => {
    const amount = Number(confirmAmt);
    const ym = localMonthStr();
    addTransactions([{ id:uid(), type:"expense", amount, memo:confirmItem.name, date:today(), category:confirmItem.category, is_group:false }]);
    setRecurring(prev=>prev.map(i=>i.id===confirmItem.id?{...i,status:"registered",last_amount:amount,last_generated_month:ym}:i));

    const tok = localStorage.getItem("sb_token");
    if (tok) {
      sb.update("recurring_transactions", { status:"registered", last_amount:amount, last_generated_month:ym }, { id:confirmItem.id }, tok).catch(e=>console.log("정기지출 확정 DB 반영 실패:", e.message));
    }
    setConfirmItem(null); setConfirmAmt("");
  };
  const [newRec, setNewRec] = useState({ name:"", amount:"", amount_type:"fixed", day_of_month:"1", icon:"📱", category:"" });
  const addRec = async () => {
    if (!newRec.name) return;
    const base = { ...newRec, amount:newRec.amount_type==="fixed"?Number(newRec.amount):null,
      day_of_month:Number(newRec.day_of_month), is_active:true, auto_register:newRec.amount_type==="fixed",
      status:newRec.amount_type==="variable"?"need_input":"pending_date", last_amount:newRec.amount_type==="variable"?Number(newRec.amount):undefined };

    let newId = "r"+Date.now();
    const tok = localStorage.getItem("sb_token");
    const fid = profile?.family_id;
    if (tok && fid) {
      try {
        const dbRow = { family_id:fid, name:base.name, amount:base.amount, amount_type:base.amount_type,
          day_of_month:base.day_of_month, category:base.category, icon:base.icon,
          is_active:true, auto_register:base.auto_register, status:base.status, last_amount:base.last_amount ?? null };
        const inserted = await sb.insert("recurring_transactions", dbRow, tok);
        if (inserted?.[0]?.id) newId = inserted[0].id;
      } catch(e) { console.log("정기지출 추가 DB 반영 실패:", e.message); }
    }

    setRecurring(prev=>[...prev, { id:newId, ...base }]);
    setShowAdd(false); setNewRec({ name:"", amount:"", amount_type:"fixed", day_of_month:"1", icon:"📱", category:"" });
  };

  const deleteRec = (id) => {
    setRecurring(prev => prev.filter(i => i.id !== id));
    setExpandedId(null);
    const tok = localStorage.getItem("sb_token");
    if (tok) {
      sb.delete("recurring_transactions", { id }, tok).catch(e => console.log("정기지출 삭제 DB 실패:", e.message));
    }
  };

  const recRowProps = { expandedId, recEditForm, setRecEditForm, monthLabel, ICONS_REC, startRecEdit, saveRecEdit, toggleActive, deleteRec, setExpandedId, allCategories };

  return (
    <div style={{ paddingBottom:110 }}>
      {/* 헤더 */}
      <div style={{ padding:"28px 20px 0" }}>
        <p style={{ color:C.textMuted, fontSize:11, margin:0, letterSpacing:1, textTransform:"uppercase" }}>관리</p>
        <h2 style={{ color:C.text, fontSize:20, margin:"4px 0 16px", fontWeight:700 }}>설정</h2>

        {/* 설정 내 탭 */}
        <div style={{ display:"flex", background:C.surfaceHigh, borderRadius:12, padding:4, gap:4, marginTop:16 }}>
          {[{v:"recurring",label:"정기지출",icon:"🔄"},{v:"budget",label:"예산",icon:"💰"},{v:"categories",label:"카테고리",icon:"🏷️"},{v:"ai",label:"AI규칙",icon:"🤖"},{v:"family",label:"정보",icon:"ℹ️"}].map(t=>(
            <button key={t.v} onClick={()=>setSettingTab(t.v)}
              style={{ flex:1, padding:"10px 6px", borderRadius:9, border:"none", background:settingTab===t.v?C.accent:"transparent",
                color:settingTab===t.v?"#fff":C.textMuted, fontSize:9, fontWeight:settingTab===t.v?700:400, cursor:"pointer", transition:"all 0.2s", display:"flex", alignItems:"center", justifyContent:"center", gap:3 }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── 카테고리 관리 ── */}
      {settingTab==="categories" && (
        <div style={{ padding:"16px 16px 0" }}>
          {/* 지출/수입 타입 전환 */}
          <div style={{ display:"flex", gap:8, marginBottom:16 }}>
            {[{v:"expense",label:"💸 지출"},{v:"income",label:"💰 수입"}].map(t=>(
              <button key={t.v} onClick={()=>{ setCatType(t.v); setEditingCat(null); setAddingTo(null); }}
                style={{ padding:"7px 18px", borderRadius:20, border:`1px solid ${catType===t.v?C.accent:C.border}`, background:catType===t.v?C.accentSoft:"transparent", color:catType===t.v?C.accent:C.textMuted, fontSize:13, fontWeight:600, cursor:"pointer" }}>
                {t.label}
              </button>
            ))}
          </div>

          {/* 카테고리 그룹 목록 */}
          {categories[catType].map(group=>(
            <div key={group.id} style={{ marginBottom:16 }}>
              {/* 그룹 헤더 */}
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8, padding:"0 4px" }}>
                <span style={{ fontSize:16 }}>{group.icon}</span>
                <span style={{ color:group.color, fontSize:13, fontWeight:700 }}>{group.name}</span>
                <span style={{ color:C.textMuted, fontSize:11 }}>{group.children.length}개</span>
              </div>

              {/* 카테고리 칩 목록 */}
              <div style={{ background:C.surface, borderRadius:14, border:`1px solid ${C.border}`, overflow:"hidden" }}>
                {group.children.map((cat,ci)=>{
                  const isEditing = editingCat?.catId===cat.id;
                  return (
                    <div key={cat.id}>
                      {/* 카테고리 행 */}
                      <div onClick={()=>{ if(isEditing){setEditingCat(null);}else{setEditingCat({groupId:group.id,catId:cat.id});setEditForm({name:cat.name,icon:cat.icon,color:cat.color});setAddingTo(null);}}}
                        style={{ display:"flex", alignItems:"center", padding:"13px 16px", borderBottom:`1px solid ${C.border}`, cursor:"pointer", background:isEditing?C.accentSoft:"transparent" }}>
                        {/* 아이콘 배지 */}
                        <div style={{ width:34, height:34, borderRadius:9, background:cat.color+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:17, marginRight:12, flexShrink:0 }}>
                          {cat.icon}
                        </div>
                        <span style={{ flex:1, color:C.text, fontSize:14, fontWeight:500 }}>{cat.name}</span>
                        <span style={{ color:isEditing?C.accent:C.textMuted, fontSize:11, border:`1px solid ${isEditing?C.accent:C.border}`, borderRadius:6, padding:"2px 8px", background:isEditing?C.accentSoft:"transparent" }}>
                          {isEditing?"닫기":"수정"}
                        </span>
                      </div>

                      {/* 인라인 수정 패널 */}
                      {isEditing && (
                        <div style={{ background:C.surfaceHigh, padding:"14px 16px 16px", borderBottom:`1px solid ${C.border}` }}>
                          {/* 아이콘 선택 */}
                          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 6px" }}>아이콘</p>
                          <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginBottom:12 }}>
                            {ICON_OPTIONS.map(ic=>(
                              <button key={ic} onClick={()=>setEditForm(f=>({...f,icon:ic}))}
                                style={{ width:34, height:34, borderRadius:8, border:`1px solid ${editForm.icon===ic?C.accent:C.border}`, background:editForm.icon===ic?C.accentSoft:C.surface, fontSize:16, cursor:"pointer" }}>{ic}</button>
                            ))}
                          </div>
                          {/* 이름 */}
                          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>이름</p>
                          <input value={editForm.name} onChange={e=>setEditForm(f=>({...f,name:e.target.value}))}
                            style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:14, boxSizing:"border-box", marginBottom:12 }} />
                          {/* 색상 */}
                          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 6px" }}>색상</p>
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:14 }}>
                            {COLOR_OPTIONS.map(col=>(
                              <button key={col} onClick={()=>setEditForm(f=>({...f,color:col}))}
                                style={{ width:28, height:28, borderRadius:"50%", background:col, border:`3px solid ${editForm.color===col?"#1A1D27":"transparent"}`, cursor:"pointer" }} />
                            ))}
                          </div>
                          {/* 버튼 */}
                          <div style={{ display:"flex", gap:8 }}>
                            <button onClick={()=>{ setDeleteConfirm({groupId:group.id,catId:cat.id,name:cat.name,oldName:cat.name}); setMigrateTo("기타"); }}
                              style={{ padding:"8px 12px", borderRadius:8, border:`1px solid ${C.expense}44`, background:"transparent", color:C.expense, fontSize:11, cursor:"pointer" }}>삭제</button>
                            <button onClick={()=>setEditingCat(null)} style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>취소</button>
                            <button onClick={saveCatEdit} style={{ flex:2, padding:"8px", borderRadius:8, border:"none", background:C.accent, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>저장</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* 새 카테고리 추가 인라인 */}
                {addingTo===group.id ? (
                  <div style={{ padding:"14px 16px" }}>
                    <p style={{ color:C.accent, fontSize:11, fontWeight:600, margin:"0 0 10px" }}>+ 새 카테고리</p>
                    <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginBottom:10 }}>
                      {ICON_OPTIONS.map(ic=>(
                        <button key={ic} onClick={()=>setNewCatForm(f=>({...f,icon:ic}))}
                          style={{ width:32, height:32, borderRadius:7, border:`1px solid ${newCatForm.icon===ic?C.accent:C.border}`, background:newCatForm.icon===ic?C.accentSoft:C.surface, fontSize:15, cursor:"pointer" }}>{ic}</button>
                      ))}
                    </div>
                    <input value={newCatForm.name} onChange={e=>setNewCatForm(f=>({...f,name:e.target.value}))} placeholder="카테고리 이름"
                      style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:14, boxSizing:"border-box", marginBottom:10 }} />
                    <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
                      {COLOR_OPTIONS.map(col=>(
                        <button key={col} onClick={()=>setNewCatForm(f=>({...f,color:col}))}
                          style={{ width:26, height:26, borderRadius:"50%", background:col, border:`3px solid ${newCatForm.color===col?"#1A1D27":"transparent"}`, cursor:"pointer" }} />
                      ))}
                    </div>
                    <div style={{ display:"flex", gap:8 }}>
                      <button onClick={()=>setAddingTo(null)} style={{ flex:1, padding:"8px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>취소</button>
                      <button onClick={()=>addCat(group.id)} disabled={!newCatForm.name.trim()}
                        style={{ flex:2, padding:"8px", borderRadius:8, border:"none", background:newCatForm.name.trim()?C.accent:C.border, color:"#fff", fontSize:13, fontWeight:700, cursor:newCatForm.name.trim()?"pointer":"default" }}>추가</button>
                    </div>
                  </div>
                ) : (
                  <button onClick={()=>{ setAddingTo(group.id); setEditingCat(null); setNewCatForm({ name:"", icon:"📦", color:group.color }); }}
                    style={{ width:"100%", padding:"12px", border:"none", background:"transparent", color:C.accent, fontSize:13, fontWeight:600, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
                    ＋ {group.name}에 카테고리 추가
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── 정기 지출 ── */}
      {settingTab==="recurring" && (
        <div style={{ padding:"16px 16px 0" }}>
          {/* 요약 카드 */}
          <div style={{ background:"linear-gradient(135deg,#EEF2FF,#E8EDFF)", borderRadius:16, padding:"18px", border:`1px solid ${C.border}`, marginBottom:16 }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
              <div>
                <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 4px", letterSpacing:1, textTransform:"uppercase" }}>이달 고정 합계</p>
                <p style={{ color:C.accent, fontSize:11, margin:"0 0 8px" }}>{monthLabel} 기준</p>
                <p style={{ color:C.expense, fontSize:26, fontWeight:800, margin:0, fontFamily:"'DM Mono',monospace" }}>{fmt(totalFixed)}<span style={{ fontSize:14, fontWeight:400, color:C.textMuted, marginLeft:4 }}>원</span></p>
              </div>
              <button onClick={()=>setShowAdd(true)} style={{ padding:"8px 14px", borderRadius:10, border:"none", background:C.accentSoft, color:C.accent, fontSize:13, fontWeight:600, cursor:"pointer" }}>+ 추가</button>
            </div>
          </div>

          {/* 확인 필요 */}
          {pendingItems.length>0 && (
            <div style={{ background:C.expense+"11", borderRadius:14, padding:"14px 16px", border:`1px solid ${C.expense}33`, marginBottom:16 }}>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:10 }}>
                <span style={{ fontSize:15 }}>⚠️</span>
                <span style={{ color:C.expense, fontSize:13, fontWeight:600 }}>{monthLabel} 금액 확인 필요</span>
              </div>
              {pendingItems.map(item=>(
                <div key={item.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 0", borderTop:`1px solid ${C.expense}22` }}>
                  <div><span style={{ color:C.text, fontSize:13 }}>{item.icon} {item.name}</span><span style={{ color:C.textMuted, fontSize:11, marginLeft:8 }}>지난달 {fmt(item.last_amount||0)}원</span></div>
                  <button onClick={()=>{ setConfirmItem(item); setConfirmAmt(String(item.last_amount||"")); }} style={{ padding:"6px 14px", borderRadius:8, border:"none", background:C.expense, color:"#fff", fontSize:12, fontWeight:600, cursor:"pointer" }}>금액 입력</button>
                </div>
              ))}
            </div>
          )}

          {/* 활성 */}
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 8px", textTransform:"uppercase", letterSpacing:0.8 }}>활성 항목 · 클릭하여 수정</p>
          <div style={{ background:C.surface, borderRadius:16, border:`1px solid ${C.border}`, overflow:"hidden", marginBottom:16 }}>
            {activeItems.map(item=><RecRow key={item.id} item={item} {...recRowProps} />)}
          </div>

          {inactiveItems.length>0 && (
            <>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 8px", textTransform:"uppercase", letterSpacing:0.8 }}>비활성 항목</p>
              <div style={{ background:C.surface, borderRadius:16, border:`1px solid ${C.border}`, overflow:"hidden" }}>
                {inactiveItems.map(item=><RecRow key={item.id} item={item} {...recRowProps} />)}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── 예산 설정 ── */}
      {settingTab==="budget" && (
        <div style={{ padding:"16px 16px 0" }}>
          {/* 안내 */}
          <div style={{ background:C.accentSoft, borderRadius:12, padding:"12px 14px", marginBottom:16, display:"flex", gap:10, alignItems:"flex-start" }}>
            <span style={{ fontSize:18 }}>💡</span>
            <p style={{ color:C.accent, fontSize:12, margin:0, lineHeight:1.6 }}>
              예산을 설정하면 홈 화면과 통계에서 달성률을 확인할 수 있어요. 전체 예산과 카테고리별 예산을 각각 설정할 수 있습니다.
            </p>
          </div>

          {/* 전체 예산 */}
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 8px", textTransform:"uppercase", letterSpacing:0.8, fontWeight:600 }}>전체 예산</p>
          <div style={{ background:C.surface, borderRadius:14, border:`1px solid ${C.border}`, padding:"16px", marginBottom:20 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <span style={{ fontSize:18 }}>🏦</span>
                <div>
                  <p style={{ color:C.text, fontSize:14, fontWeight:600, margin:0 }}>이달 총 지출 한도</p>
                  <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>초과 시 홈에서 경고 표시</p>
                </div>
              </div>
              <label style={{ position:"relative", display:"inline-block", width:44, height:24, flexShrink:0 }}>
                <input type="checkbox" checked={budgets.totalEnabled}
                  onChange={e=>setBudgets(b=>({...b,totalEnabled:e.target.checked}))}
                  style={{ opacity:0, width:0, height:0 }} />
                <span style={{ position:"absolute", cursor:"pointer", inset:0, background:budgets.totalEnabled?C.accent:C.border, borderRadius:24, transition:"0.2s" }}>
                  <span style={{ position:"absolute", content:"", height:18, width:18, left: budgets.totalEnabled?22:3, bottom:3, background:"#fff", borderRadius:"50%", transition:"0.2s" }} />
                </span>
              </label>
            </div>
            {budgets.totalEnabled && (
              <div style={{ display:"flex", alignItems:"center", background:C.surfaceHigh, borderRadius:10, border:`1px solid ${C.border}`, overflow:"hidden" }}>
                <input type="number" value={budgets.total||""}
                  onChange={e=>setBudgets(b=>({...b,total:Number(e.target.value)}))}
                  placeholder="예) 1500000"
                  style={{ flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:17, padding:"13px 16px", fontFamily:"'DM Mono',monospace" }} />
                <span style={{ color:C.textMuted, fontSize:13, paddingRight:16 }}>원</span>
              </div>
            )}
          </div>

          {/* 카테고리별 예산 */}
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 8px", textTransform:"uppercase", letterSpacing:0.8, fontWeight:600 }}>카테고리별 예산</p>
          <div style={{ background:C.surface, borderRadius:14, border:`1px solid ${C.border}`, overflow:"hidden", marginBottom:20 }}>
            {[...categories.expense, ...categories.income].flatMap(g=>g.children).map((cat,i,arr)=>{
              const val = budgets.categories[cat.name]||"";
              return (
                <div key={cat.id} style={{ display:"flex", alignItems:"center", padding:"13px 16px", borderBottom: i<arr.length-1?`1px solid ${C.border}`:"none", gap:12 }}>
                  <div style={{ width:34, height:34, borderRadius:9, background:cat.color+"22", display:"flex", alignItems:"center", justifyContent:"center", fontSize:17, flexShrink:0 }}>
                    {cat.icon}
                  </div>
                  <span style={{ flex:1, color:C.text, fontSize:13, fontWeight:500 }}>{cat.name}</span>
                  <div style={{ display:"flex", alignItems:"center", background:val?C.accentSoft:C.surfaceHigh, borderRadius:8, border:`1px solid ${val?C.accent:C.border}`, overflow:"hidden", width:120 }}>
                    <input type="number" value={val}
                      onChange={e=>setBudgets(b=>({...b,categories:{...b.categories,[cat.name]:Number(e.target.value)||""}}))}
                      placeholder="미설정"
                      style={{ width:"100%", background:"transparent", border:"none", outline:"none", color:C.text, fontSize:12, padding:"8px 10px", fontFamily:"'DM Mono',monospace", textAlign:"right" }} />
                    <span style={{ color:C.textMuted, fontSize:11, paddingRight:8, flexShrink:0 }}>원</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {settingTab==="ai" && (
        <AIRulesTab />
      )}

      {settingTab==="family" && (
        <div style={{ padding:"16px 16px 0" }}>
          <FamilyInfoCard />
          <div style={{ background:C.surface, borderRadius:16, border:"1px solid "+C.border, padding:"16px", marginTop:8 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 12px", fontWeight:600, textTransform:"uppercase", letterSpacing:0.8 }}>앱 정보</p>
            {[{label:"앱 버전",value:"v"+APP_VERSION,accent:true},{label:"서비스",value:"우리집 가계부"},{label:"문의",value:"가족 내 공유용"}].map((row,i,arr)=>(
              <div key={row.label} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"10px 0", borderBottom:i<arr.length-1?"1px solid "+C.border:"none" }}>
                <span style={{ color:C.text, fontSize:14 }}>{row.label}</span>
                <span style={{ color:row.accent?C.accent:C.textMuted, fontSize:14, fontWeight:row.accent?700:400 }}>{row.value}</span>
              </div>
            ))}
          </div>
          {/* ── 디버그 로그 뷰어 (해결 후 이 블록 삭제) ── */}
          {/* ── 디버그 로그 뷰어 끝 ── */}
        </div>
      )}

      {/* 삭제 + 이전 모달 */}
      {deleteConfirm && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", zIndex:300, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:C.surface, borderRadius:"20px 20px 0 0", padding:"24px 20px 36px", width:"100%", maxWidth:430, border:`1px solid ${C.border}` }}>
            {/* 제목 */}
            <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 6px" }}>🗑️ 카테고리 삭제</p>
            <p style={{ color:C.textMuted, fontSize:13, margin:"0 0 16px" }}>
              <span style={{ color:C.expense, fontWeight:600 }}>"{deleteConfirm.name}"</span> 카테고리를 삭제합니다
            </p>

            {/* 영향받는 거래 수 */}
            {(() => {
              const count = getAffectedCount(deleteConfirm.oldName);
              return count > 0 ? (
                <div style={{ background:C.expense+"11", borderRadius:10, padding:"10px 14px", marginBottom:16, display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ fontSize:16 }}>⚠️</span>
                  <p style={{ color:C.expense, fontSize:13, margin:0 }}>
                    이 카테고리를 사용 중인 거래 <span style={{ fontWeight:700 }}>{count}건</span>이 있어요
                  </p>
                </div>
              ) : (
                <div style={{ background:C.income+"11", borderRadius:10, padding:"10px 14px", marginBottom:16, display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ fontSize:16 }}>✅</span>
                  <p style={{ color:C.income, fontSize:13, margin:0 }}>이 카테고리를 사용 중인 거래가 없어요</p>
                </div>
              );
            })()}

            {/* 이전 대상 선택 */}
            {getAffectedCount(deleteConfirm.oldName) > 0 && (
              <div style={{ marginBottom:16 }}>
                <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 8px", fontWeight:600 }}>
                  기존 거래를 어디로 이전할까요?
                </p>
                <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                  {getMigrateOptions().map(name => {
                    const allCats = categories[catType].flatMap(g=>g.children);
                    const cat = allCats.find(c=>c.name===name)||{icon:"📦",color:C.textMuted};
                    return (
                      <button key={name} onClick={()=>setMigrateTo(name)}
                        style={{ padding:"6px 12px", borderRadius:20, border:`1px solid ${migrateTo===name?cat.color||C.accent:C.border}`,
                          background:migrateTo===name?(cat.color||C.accent)+"22":"transparent",
                          color:migrateTo===name?cat.color||C.accent:C.textMuted,
                          fontSize:12, fontWeight:migrateTo===name?700:400, cursor:"pointer" }}>
                        {cat.icon} {name}
                      </button>
                    );
                  })}
                </div>
                {/* 선택된 이전 대상 요약 */}
                <div style={{ marginTop:10, padding:"8px 12px", background:C.surfaceHigh, borderRadius:8 }}>
                  <span style={{ color:C.textMuted, fontSize:12 }}>
                    거래 {getAffectedCount(deleteConfirm.oldName)}건 →{" "}
                    <span style={{ color:C.text, fontWeight:600 }}>"{migrateTo}"</span>
                    으로 이전됩니다
                  </span>
                </div>
              </div>
            )}

            {/* 버튼 */}
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>{ setDeleteConfirm(null); setMigrateTo("기타"); }}
                style={{ flex:1, padding:"14px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontWeight:600 }}>
                취소
              </button>
              <button onClick={execDelete}
                style={{ flex:1, padding:"14px", borderRadius:12, border:"none", background:C.expense, color:"#fff", fontSize:14, cursor:"pointer", fontWeight:700 }}>
                삭제
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 변동금액 확정 모달 */}
      {confirmItem && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", zIndex:200, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:C.surface, borderRadius:"20px 20px 0 0", padding:"24px 20px 40px", width:"100%", maxWidth:430, border:`1px solid ${C.border}` }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
              <span style={{ fontSize:24 }}>{confirmItem.icon}</span>
              <div>
                <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:0 }}>{confirmItem.name}</p>
                <p style={{ color:C.accent, fontSize:12, margin:"2px 0 0" }}>{monthLabel} 금액을 입력해주세요</p>
              </div>
            </div>
            <div style={{ background:C.surfaceHigh, borderRadius:10, padding:"10px 14px", marginBottom:12 }}>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 2px" }}>지난달</p>
              <p style={{ color:C.textSub, fontSize:14, fontWeight:600, margin:0, fontFamily:"'DM Mono',monospace" }}>{fmt(confirmItem.last_amount||0)}원</p>
            </div>
            <div style={{ display:"flex", alignItems:"center", background:C.surfaceHigh, borderRadius:10, border:`1px solid ${C.border}`, overflow:"hidden", marginBottom:16 }}>
              <input type="number" value={confirmAmt} onChange={e=>setConfirmAmt(e.target.value)}
                style={{ flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:18, padding:"14px 16px", fontFamily:"'DM Mono',monospace" }} />
              <span style={{ color:C.textMuted, fontSize:14, paddingRight:16 }}>원</span>
            </div>
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setConfirmItem(null)} style={{ flex:1, padding:"14px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:15, cursor:"pointer" }}>취소</button>
              <button onClick={submitConfirm} disabled={!confirmAmt} style={{ flex:2, padding:"14px", borderRadius:12, border:"none", background:confirmAmt?C.accent:C.border, color:"#fff", fontSize:15, fontWeight:700, cursor:confirmAmt?"pointer":"default" }}>등록하기</button>
            </div>
          </div>
        </div>
      )}

      {/* 정기항목 추가 모달 */}
      {showAdd && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", zIndex:200, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:C.surface, borderRadius:"20px 20px 0 0", padding:"24px 20px 40px", width:"100%", maxWidth:430, border:`1px solid ${C.border}` }}>
            <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 20px" }}>정기 지출 추가</p>
            {[{label:"이름",field:"name",type:"text",placeholder:"넷플릭스, 관리비 등"},{label:"매달 결제일",field:"day_of_month",type:"number",placeholder:"1~31"}].map(f=>(
              <div key={f.field} style={{ marginBottom:12 }}>
                <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>{f.label}</p>
                <input type={f.type} value={newRec[f.field]} onChange={e=>setNewRec(n=>({...n,[f.field]:e.target.value}))} placeholder={f.placeholder}
                  style={{ width:"100%", background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 14px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
              </div>
            ))}
            <div style={{ marginBottom:12 }}>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>금액 유형</p>
              <div style={{ display:"flex", gap:8 }}>
                {[{v:"fixed",label:"고정"},{v:"variable",label:"변동"}].map(o=>(
                  <button key={o.v} onClick={()=>setNewRec(n=>({...n,amount_type:o.v}))} style={{ flex:1, padding:"10px", borderRadius:10, border:`1px solid ${newRec.amount_type===o.v?C.accent:C.border}`, background:newRec.amount_type===o.v?C.accentSoft:"transparent", color:newRec.amount_type===o.v?C.accent:C.textMuted, fontSize:12, cursor:"pointer" }}>{o.label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom:12 }}>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>카테고리</p>
              <select value={newRec.category} onChange={e=>setNewRec(n=>({...n,category:e.target.value}))}
                style={{ width:"100%", background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 14px", color:C.text, fontSize:14, boxSizing:"border-box" }}>
                <option value="">선택안함</option>
                {allCategories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
              </select>
            </div>
            <div style={{ marginBottom:20 }}>
              <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 5px" }}>{newRec.amount_type==="fixed"?"금액":"지난달 금액 (참고)"}</p>
              <input type="number" value={newRec.amount} onChange={e=>setNewRec(n=>({...n,amount:e.target.value}))} placeholder="0"
                style={{ width:"100%", background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 14px", color:C.text, fontSize:14, boxSizing:"border-box" }} />
            </div>
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setShowAdd(false)} style={{ flex:1, padding:"14px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:15, cursor:"pointer" }}>취소</button>
              <button onClick={()=>{
                if (!newRec.name) return;
                if (!newRec.amount) { alert("금액을 입력해 주세요"); return; }
                setAddConfirm(true);
              }} style={{ flex:2, padding:"14px", borderRadius:12, border:"none", background:C.accent, color:"#fff", fontSize:15, fontWeight:700, cursor:"pointer" }}>추가하기</button>
            </div>
          </div>
        </div>
      )}

      {/* 정기항목 추가 확인 모달 */}
      {addConfirm && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:250, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 24px" }}>
          <div style={{ background:C.surface, borderRadius:20, padding:"24px", width:"100%", maxWidth:380, border:`1px solid ${C.border}` }}>
            <div style={{ textAlign:"center", marginBottom:20 }}>
              <div style={{ fontSize:40, marginBottom:12 }}>{newRec.icon}</div>
              <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 8px" }}>"{newRec.name}" 항목을 추가할까요?</p>
              <p style={{ color:C.textMuted, fontSize:13, margin:0 }}>
                {newRec.amount_type==="fixed"?"매달 자동으로 등록돼요":"매달 금액을 입력해야 해요"} · {fmt(Number(newRec.amount))}원
              </p>
            </div>
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setAddConfirm(false)}
                style={{ flex:1, padding:"13px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontWeight:600 }}>다음에</button>
              <button onClick={()=>{ setAddConfirm(false); addRec(); }}
                style={{ flex:1, padding:"13px", borderRadius:12, border:"none", background:C.accent, color:"#fff", fontSize:14, cursor:"pointer", fontWeight:700 }}>추가</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function FamilyInfoCard() {
  const { token, profile, handleSignOut, setProfile, setTransactions, setRecurring } = useApp();
  const [family,  setFamily]  = useState(null);
  const [copied,  setCopied]  = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editFamilyName, setEditFamilyName] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPwConfirm, setNewPwConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [confirm, setConfirm] = useState(null); // null | "leave"
  const [working, setWorking] = useState(false);
  const [leaveCode, setLeaveCode] = useState("");
  const [members, setMembers] = useState([]);

  useEffect(() => {
    if (!profile?.family_id || !token) { setLoading(false); return; }
    sb.select("families", `id=eq.${profile.family_id}`, token)
      .then(data => { if (data?.length) setFamily(data[0]); setLoading(false); })
      .catch(() => setLoading(false));
    sb.select("profiles", `family_id=eq.${profile.family_id}`, token)
      .then(data => { if (data?.length) setMembers(data); })
      .catch(() => {});
  }, [profile?.family_id, token]);

  const copyCode = () => {
    if (!family?.invite_code) return;
    if (navigator.clipboard) navigator.clipboard.writeText(family.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // 가족 탈퇴 (나만)
  const handleLeave = async () => {
    setWorking(true);
    try {
      await sb.update("profiles", { family_id: null, role: "member" }, { id: profile.id }, token);
      setProfile(p => ({ ...p, family_id: null }));
      setTransactions([]);
      setRecurring([]);
      setConfirm(null);
    } catch(e) { alert("탈퇴 실패: " + e.message); }
    setWorking(false);
  };

  // 가족 해체 (전체 삭제)
  const handleDelete = async () => {
    setWorking(true);
    try {
      const fid = profile.family_id;
      // 1) 거래 삭제
      await sb.delete("transactions", { family_id: fid }, token);
      // 2) 정기지출 삭제
      await sb.delete("recurring_transactions", { family_id: fid }, token);
      // 3) 예산 삭제
      await sb.delete("budgets", { family_id: fid }, token);
      // 4) 카테고리 하위 먼저 삭제
      const allCats = await sb.select("categories", `family_id=eq.${fid}`, token);
      const childCats = (allCats||[]).filter(c=>c.parent_id);
      const parentCats = (allCats||[]).filter(c=>!c.parent_id);
      for (const c of childCats) await sb.delete("categories", { id: c.id }, token);
      for (const c of parentCats) await sb.delete("categories", { id: c.id }, token);
      // 5) 가족 삭제 (profiles null 처리 전에 먼저!)
      await sb.delete("families", { id: fid }, token);
      // 6) 프로필 family_id null - id로 직접 지정
      await sb.update("profiles", { family_id: null }, { id: profile.id }, token);

      setProfile(p => ({ ...p, family_id: null }));
      setTransactions([]);
      setRecurring([]);
      setConfirm(null);
    } catch(e) { alert("해체 실패: " + e.message); }
    setWorking(false);
  };

  return (
    <>
      <div style={{ background:C.surface, borderRadius:16, border:`1px solid ${C.border}`, padding:"16px", marginBottom:16 }}>
        {/* 헤더 */}
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <div style={{ width:38, height:38, borderRadius:12, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20 }}>👨‍👩‍👧</div>
            <div>
              <p style={{ color:C.text, fontSize:14, fontWeight:700, margin:0 }}>{family?.name || "우리 가족"}</p>
              <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>{profile?.name||""} · {profile?.role==="owner"?"가족장":"멤버"}</p>
            </div>
          </div>
          <div style={{ display:"flex", gap:6 }}>
            <button onClick={()=>{ setEditName(profile?.name||""); setEditFamilyName(family?.name||""); setEditing(true); }}
              style={{ padding:"6px 12px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.accent, fontSize:12, cursor:"pointer" }}>
              수정
            </button>
            <button onClick={handleSignOut}
              style={{ padding:"6px 12px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, cursor:"pointer" }}>
              로그아웃
            </button>
          </div>
        </div>

        {/* 이름 수정 모달 */}
        {editing && (
          <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", zIndex:400, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 24px" }}>
            <div style={{ background:C.surface, borderRadius:20, padding:"24px", width:"100%", maxWidth:380, border:`1px solid ${C.border}` }}>
              <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 20px" }}>이름 수정</p>
              <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>내 이름</p>
              <input value={editName} onChange={e=>setEditName(e.target.value)}
                style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:14 }} />
              <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>가족 이름</p>
              <input value={editFamilyName} onChange={e=>setEditFamilyName(e.target.value)}
                style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:20 }} />

              {/* 비밀번호 변경 섹션 */}
              <div style={{ borderTop:`1px solid ${C.border}`, paddingTop:16, marginBottom:6 }}>
                <p style={{ color:C.textMuted, fontSize:11, fontWeight:600, margin:"0 0 12px" }}>🔒 비밀번호 변경 (선택)</p>
                <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>새 비밀번호</p>
                <input type="password" value={newPw} onChange={e=>{ setNewPw(e.target.value); setPwMsg(""); }}
                  placeholder="6자 이상"
                  style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:10 }} />
                <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>새 비밀번호 확인</p>
                <input type="password" value={newPwConfirm} onChange={e=>{ setNewPwConfirm(e.target.value); setPwMsg(""); }}
                  placeholder="비밀번호 재입력"
                  style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:6 }} />
                {pwMsg && <p style={{ color:pwMsg.includes("완료")?C.income:C.expense, fontSize:12, margin:"0 0 10px" }}>{pwMsg}</p>}
              </div>

              <div style={{ display:"flex", gap:10, marginTop:8 }}>
                <button onClick={()=>{ setEditing(false); setNewPw(""); setNewPwConfirm(""); setPwMsg(""); }}
                  style={{ flex:1, padding:"13px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontWeight:600 }}>
                  취소
                </button>
                <button onClick={async () => {
                  const tok = localStorage.getItem("sb_token");

                  // 이름 저장
                  if (editName.trim()) {
                    await sb.update("profiles", { name: editName.trim() }, { id: profile.id }, tok);
                    setProfile(p => ({ ...p, name: editName.trim() }));
                  }
                  if (editFamilyName.trim()) {
                    await sb.update("families", { name: editFamilyName.trim() }, { id: family.id }, tok);
                    setFamily(f => ({ ...f, name: editFamilyName.trim() }));
                  }

                  // 비밀번호 변경
                  if (newPw || newPwConfirm) {
                    if (newPw.length < 6) { setPwMsg("비밀번호는 6자 이상이어야 해요"); return; }
                    if (newPw !== newPwConfirm) { setPwMsg("비밀번호가 일치하지 않아요"); return; }
                    try {
                      await sb.updateUser({ password: newPw }, tok);
                      setPwMsg("비밀번호 변경 완료 ✅");
                      setNewPw(""); setNewPwConfirm("");
                      setTimeout(() => { setEditing(false); setPwMsg(""); }, 1000);
                      return;
                    } catch(e) { setPwMsg("비밀번호 변경 실패: " + (e.message||"")); return; }
                  }

                  setEditing(false);
                }}
                  style={{ flex:1, padding:"13px", borderRadius:12, border:"none", background:C.accent, color:"#fff", fontSize:14, cursor:"pointer", fontWeight:700 }}>
                  저장
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 초대코드 */}
        <div style={{ background:C.surfaceHigh, borderRadius:12, padding:"12px 14px", marginBottom:12 }}>
          <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 8px", fontWeight:600 }}>🔑 가족 초대코드</p>
          {loading ? (
            <p style={{ color:C.textMuted, fontSize:13, margin:0 }}>불러오는 중...</p>
          ) : (
            <>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
                <span style={{ color:C.accent, fontSize:24, fontWeight:800, letterSpacing:6, fontFamily:"'DM Mono',monospace" }}>
                  {family?.invite_code || "??????"}
                </span>
                <button onClick={copyCode}
                  style={{ padding:"8px 16px", borderRadius:10, border:"none", background:copied?C.income:C.accent, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer", transition:"background 0.2s" }}>
                  {copied?"✓ 복사됨":"복사"}
                </button>
              </div>
              <p style={{ color:C.textMuted, fontSize:11, margin:0, lineHeight:1.5 }}>
                이 코드를 가족에게 공유하면 같은 가계부를 함께 쓸 수 있어요
              </p>
            </>
          )}
        </div>

        {/* 가족 멤버 */}
        {members.length > 0 && (
          <div style={{ background:C.surfaceHigh, borderRadius:12, padding:"12px 14px", marginBottom:12 }}>
            <p style={{ color:C.textMuted, fontSize:11, margin:"0 0 10px", fontWeight:600 }}>👨‍👩‍👧 가족 멤버 ({members.length}명)</p>
            {members.map((m, i) => (
              <div key={m.id} style={{ display:"flex", alignItems:"center", gap:10,
                padding:"8px 0", borderBottom: i < members.length-1 ? `1px solid ${C.border}` : "none" }}>
                <div style={{ width:32, height:32, borderRadius:10, background:C.accentSoft,
                  display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, flexShrink:0 }}>
                  {m.id === profile.id ? "🙋" : "👤"}
                </div>
                <div style={{ flex:1 }}>
                  <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:0 }}>
                    {m.name || "이름 없음"}
                    {m.id === profile.id && <span style={{ color:C.accent, fontSize:11, marginLeft:6 }}>나</span>}
                  </p>
                  <p style={{ color:C.textMuted, fontSize:11, margin:0 }}>
                    {m.role === "owner" ? "가족장" : "멤버"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 가족 관리 버튼 */}
        <div style={{ display:"flex", gap:8 }}>
          <button onClick={()=>setConfirm("leave")}
            style={{ flex:1, padding:"10px", borderRadius:10, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer" }}>
            가족 탈퇴
          </button>
        </div>
      </div>

      {/* 확인 모달 */}
      {confirm && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", zIndex:400, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 24px" }}>
          <div style={{ background:C.surface, borderRadius:20, padding:"24px", width:"100%", maxWidth:380, border:`1px solid ${C.border}` }}>
            <div style={{ textAlign:"center", marginBottom:20 }}>
              <div style={{ fontSize:44, marginBottom:12 }}>🚪</div>
              <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"0 0 8px" }}>가족에서 탈퇴할까요?</p>
              <p style={{ color:C.textMuted, fontSize:13, margin:0, lineHeight:1.6 }}>
                나만 가족에서 나가요. 다른 가족의 데이터는 유지됩니다.
              </p>
            </div>
            <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>가족 초대코드를 입력해야 탈퇴할 수 있어요</p>
            <input
              value={leaveCode}
              onChange={e=>setLeaveCode(e.target.value.toUpperCase())}
              placeholder="초대코드 6자리"
              maxLength={6}
              style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:16, textAlign:"center", letterSpacing:4 }}
            />
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>{ setConfirm(null); setLeaveCode(""); }} disabled={working}
                style={{ flex:1, padding:"13px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontWeight:600 }}>
                취소
              </button>
              <button onClick={handleLeave} disabled={working || leaveCode !== family?.invite_code}
                style={{ flex:1, padding:"13px", borderRadius:12, border:"none", background:leaveCode===family?.invite_code?C.expense:C.border, color:"#fff", fontSize:14, cursor:leaveCode===family?.invite_code?"pointer":"default", fontWeight:700 }}>
                {working ? "처리 중..." : "탈퇴"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ══════════════════════════════════════════════════════════════
// 하단 ＋ 버튼 — 아래에서 올라오는 빠른 입력 시트 / AI·사진·묶음 입력 창
// ══════════════════════════════════════════════════════════════

// 키보드가 올라와 화면 아래가 가려질 때 시트를 키보드 위로 올리기 위한 값 계산
// (visualViewport: 키보드를 뺀 실제로 보이는 영역. 지원하지 않으면 기본 위치)
function calcSheetViewport(innerHeight, vv) {
  if (!vv) return { bottom:0, maxHeight:Math.round(innerHeight * 0.88) };
  const bottom = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
  return { bottom, maxHeight: bottom > 0 ? Math.max(260, Math.round(vv.height - 12)) : Math.round(vv.height * 0.88) };
}

function QuickAddSheet({ onClose, onOpenAi }) {
  const { allCategories, addTransactions } = useApp();
  const [form, setForm] = useState({ type:"expense", date:today(), memo:"", amount:"", category:"" });
  const [lastAdded, setLastAdded] = useState(null); // { memo, amount, type, count }
  const [vp, setVp] = useState(() => calcSheetViewport(window.innerHeight, window.visualViewport));
  const memoRef = useRef(null);
  const amountRef = useRef(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setVp(calcSheetViewport(window.innerHeight, vv));
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); };
  }, []);

  const canAdd = !!form.memo.trim() && !!form.amount;
  const add = () => {
    if (!canAdd) return;
    const amount = Number(form.amount);
    const memo = form.memo.trim();
    addTransactions([{
      id:uid(), type:form.type, amount, memo, date:form.date,
      category: form.category || allCategories.find(c=>c.type===form.type)?.name || "기타",
      is_group:false,
    }]);
    setLastAdded(prev => ({ memo, amount, type:form.type, count:(prev?.count || 0) + 1 }));
    setForm(f => ({ ...f, memo:"", amount:"" })); // 유형/날짜/카테고리는 유지 — 연속 입력 편의
    if (memoRef.current) memoRef.current.focus();
  };

  const accent = form.type === "income" ? C.income : C.expense;
  return (
    <div style={{ position:"fixed", inset:0, zIndex:350 }} onClick={onClose}>
      <style>{`@keyframes sheetUp { from { transform:translate(-50%, 28px); opacity:0; } to { transform:translate(-50%, 0); opacity:1; } }`}</style>
      <div style={{ position:"absolute", inset:0, background:"rgba(0,0,0,0.4)" }} />
      <div onClick={e=>e.stopPropagation()}
        style={{ position:"absolute", left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:430, bottom:vp.bottom, maxHeight:vp.maxHeight,
          overflowY:"auto", background:C.surface, borderRadius:"20px 20px 0 0", border:`1px solid ${C.border}`, borderBottom:"none",
          padding:"0 16px calc(16px + env(safe-area-inset-bottom, 0px))", boxSizing:"border-box", boxShadow:"0 -8px 30px rgba(0,0,0,0.15)", animation:"sheetUp 0.22s ease" }}>
        <div style={{ display:"flex", justifyContent:"center", padding:"10px 0 4px" }}>
          <div style={{ width:36, height:4, borderRadius:2, background:C.border }} />
        </div>
        <p style={{ color:C.text, fontSize:16, fontWeight:700, margin:"6px 0 14px" }}>＋ 빠른 추가</p>

        <div style={{ display:"grid", gridTemplateColumns:"1fr minmax(132px,1.1fr)", gap:8, marginBottom:8 }}>
          <div style={{ display:"flex", gap:6 }}>
            {["expense","income"].map(t=>(
              <button key={t} onClick={()=>setForm(f=>({ ...f, type:t, category: allCategories.find(c=>c.type===t)?.name || "" }))}
                style={{ flex:1, minWidth:0, padding:"0 8px", height:38, borderRadius:8, border:`1px solid ${form.type===t?(t==="income"?C.income:C.expense):C.border}`, background:form.type===t?(t==="income"?C.income+"22":C.expense+"22"):"transparent", color:form.type===t?(t==="income"?C.income:C.expense):C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer" }}>
                {t==="expense" ? "💸 지출" : "💰 수입"}
              </button>
            ))}
          </div>
          <input type="date" value={form.date} onChange={e=>setForm(f=>({ ...f, date:e.target.value }))}
            style={{ width:"100%", minWidth:0, height:38, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"0 8px", color:C.text, fontSize:13, boxSizing:"border-box", overflow:"hidden" }} />
        </div>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:8 }}>
          <input ref={memoRef} value={form.memo} onChange={e=>setForm(f=>({ ...f, memo:e.target.value }))} placeholder="사용처"
            onKeyDown={e=>{ if (e.key === "Enter" && amountRef.current) amountRef.current.focus(); }}
            style={{ minWidth:0, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px", color:C.text, fontSize:14, boxSizing:"border-box", width:"100%" }} />
          <input ref={amountRef} type="number" value={form.amount} onChange={e=>setForm(f=>({ ...f, amount:e.target.value }))} placeholder="금액"
            onKeyDown={e=>{ if (e.key === "Enter") add(); }}
            style={{ minWidth:0, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px", color:accent, fontSize:14, fontWeight:600, fontFamily:"'DM Mono',monospace", boxSizing:"border-box", width:"100%" }} />
        </div>

        <select value={form.category} onChange={e=>setForm(f=>({ ...f, category:e.target.value }))}
          style={{ width:"100%", minWidth:0, background:C.surfaceHigh, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px", color:C.text, fontSize:14, boxSizing:"border-box", marginBottom:10 }}>
          <option value="">카테고리 선택</option>
          {allCategories.filter(c=>c.type===form.type).map(c=><option key={c.id} value={c.name}>{c.icon} {c.name}</option>)}
        </select>

        {lastAdded && (
          <p style={{ color:C.income, fontSize:12, fontWeight:600, margin:"0 0 10px", lineHeight:1.5 }}>
            ✓ {lastAdded.memo} {fmt(lastAdded.amount)}원 추가됨 · 이번에 {lastAdded.count}건
          </p>
        )}

        <div style={{ display:"flex", gap:8, marginBottom:10 }}>
          <button onClick={onClose}
            style={{ flex:1, padding:"12px", borderRadius:10, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer" }}>닫기</button>
          <button onClick={add} disabled={!canAdd}
            style={{ flex:2, padding:"12px", borderRadius:10, border:"none", background:canAdd?C.accent:C.border, color:"#fff", fontSize:14, fontWeight:700, cursor:canAdd?"pointer":"default" }}>추가</button>
        </div>

        <button onClick={onOpenAi}
          style={{ width:"100%", padding:"12px", borderRadius:10, border:`1px solid ${C.accent}55`, background:C.accentSoft, color:C.accent, fontSize:13, fontWeight:700, cursor:"pointer" }}>
          🤖 AI · 사진 · 묶음으로 입력하기 ›
        </button>
      </div>
    </div>
  );
}

// 이전 ＋ 탭 화면(AI 문장·음성·사진 입력, 묶음 입력)을 새 창으로 띄움
function AiInputWindow({ onClose }) {
  return (
    <div style={{ position:"fixed", inset:0, zIndex:400, background:"rgba(0,0,0,0.4)" }}>
      <div style={{ position:"absolute", left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:430, top:0, bottom:0, background:C.bg, overflowY:"auto" }}>
        <div style={{ position:"sticky", top:0, zIndex:5, display:"flex", justifyContent:"space-between", alignItems:"center",
          padding:"calc(10px + env(safe-area-inset-top, 0px)) 16px 10px", background:C.bg, borderBottom:`1px solid ${C.border}` }}>
          <button onClick={onClose}
            style={{ padding:"7px 12px", borderRadius:9, border:`1px solid ${C.border}`, background:C.surface, color:C.textSub, fontSize:13, fontWeight:600, cursor:"pointer" }}>← 닫기</button>
          <span style={{ color:C.textMuted, fontSize:12 }}>AI · 사진 · 묶음 입력</span>
        </div>
        <InputScreen />
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// 탭 + 메인 앱
// ══════════════════════════════════════════════════════════════
const TABS = [
  { id:"home",         label:"홈",   icon:"🏡" },
  { id:"transactions", label:"내역", icon:"🧾" },
  { id:"input",        label:"입력", icon:"＋" },
  { id:"stats",        label:"통계", icon:"📈" },
  { id:"settings",     label:"설정", icon:"⚙️" },
];

// ── 로그인/회원가입 화면 ──────────────────────────────────────
function AuthScreen({ onAuth }) {
  const [mode,     setMode]     = useState("login");
  const [email,    setEmail]    = useState(() => localStorage.getItem("sb_saved_email") || "");
  const [password, setPassword] = useState("");
  const [name,     setName]     = useState("");
  const [error,    setError]    = useState("");
  const [loading,  setLoading]  = useState(false);
  const [verified, setVerified] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(() => !!localStorage.getItem("sb_saved_email"));

  const handle = async () => {
    setError(""); setLoading(true);
    try {
      if (mode === "login") {
        const res = await sb.signIn(email, password);
        if (res.error) {
          const msg = res.error.message || "";
          if (msg.includes("Invalid login") || msg.includes("invalid_credentials")) {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(email);
            if (resetError?.message?.includes("User not found") || resetError?.status === 422 || resetError?.status === 400) {
              throw new Error("가입되지 않은 이메일이에요. 회원가입을 먼저 해주세요");
            } else {
              throw new Error("비밀번호가 틀렸어요");
            }
          }
          if (msg.includes("Email not confirmed"))
            throw new Error("이메일 인증이 완료되지 않았어요. 받은 편지함을 확인해주세요");
          if (msg.includes("Too many requests"))
            throw new Error("잠시 후 다시 시도해주세요");
          throw new Error(msg || "로그인 실패");
        }
        localStorage.setItem("sb_token", res.access_token);
        if (res.refresh_token) localStorage.setItem("sb_refresh_token", res.refresh_token);
        if (res.user?.id) localStorage.setItem("sb_user_id", res.user.id);
        if (rememberEmail) localStorage.setItem("sb_saved_email", email);
        else localStorage.removeItem("sb_saved_email");
        if (!res.user?.id) throw new Error("로그인 정보를 불러오지 못했어요. 다시 시도해주세요");
        onAuth(res.access_token, res.user, res.refresh_token);
      } else {
        const res = await sb.signUp(email, password);
        if (res.error) {
          if (res.error.message?.includes("already registered") || res.error.message?.includes("already been registered"))
            throw new Error("이미 가입된 이메일이에요. 로그인을 시도해보세요.");
          throw new Error(res.error.message || "회원가입 실패");
        }
        if (!res.access_token) { setVerified(true); setLoading(false); return; }
        localStorage.setItem("sb_token", res.access_token);
        if (res.refresh_token) localStorage.setItem("sb_refresh_token", res.refresh_token);
        if (res.user?.id) localStorage.setItem("sb_user_id", res.user.id);
        onAuth(res.access_token, res.user, res.refresh_token);
      }
    } catch(e) { setError(e.message); }
    setLoading(false);
  };

  if (verified) return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"24px" }}>
      <div style={{ width:"100%", maxWidth:380, textAlign:"center" }}>
        <div style={{ fontSize:56, marginBottom:20 }}>📧</div>
        <h2 style={{ color:C.text, fontSize:22, fontWeight:800, margin:"0 0 12px" }}>이메일을 확인해주세요</h2>
        <p style={{ color:C.textMuted, fontSize:14, margin:"0 0 8px", lineHeight:1.6 }}>
          <span style={{ color:C.accent, fontWeight:600 }}>{email}</span> 으로<br/>인증 링크를 보냈어요
        </p>
        <p style={{ color:C.textMuted, fontSize:13, margin:"0 0 32px" }}>메일의 링크를 클릭하면 가입이 완료됩니다</p>
        <button onClick={()=>{ setVerified(false); setMode("login"); }}
          style={{ width:"100%", padding:"15px", borderRadius:12, border:"none", background:C.accent, color:"#fff", fontSize:16, fontWeight:700, cursor:"pointer" }}>
          로그인하러 가기
        </button>
        <p style={{ color:C.textMuted, fontSize:12, marginTop:16 }}>메일이 안 왔나요? 스팸함을 확인해보세요</p>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"24px" }}>
      <div style={{ width:"100%", maxWidth:380 }}>        <div style={{ textAlign:"center", marginBottom:36 }}>
          <div style={{ fontSize:52, marginBottom:12 }}>🏡</div>
          <h1 style={{ color:C.text, fontSize:26, fontWeight:800, margin:"0 0 6px" }}>우리집 가계부</h1>
          <p style={{ color:C.textMuted, fontSize:14, margin:0 }}>부부가 함께 쓰는 스마트 가계부</p>
        </div>
        <div style={{ display:"flex", background:C.surfaceHigh, borderRadius:12, padding:4, gap:4, marginBottom:24 }}>
          {[{v:"login",label:"로그인"},{v:"signup",label:"회원가입"}].map(t=>(
            <button key={t.v} onClick={()=>{ setMode(t.v); setError(""); }}
              style={{ flex:1, padding:"10px", borderRadius:9, border:"none", background:mode===t.v?C.accent:"transparent", color:mode===t.v?"#fff":C.textMuted, fontSize:14, fontWeight:mode===t.v?700:400, cursor:"pointer" }}>
              {t.label}
            </button>
          ))}
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:12, marginBottom:16 }}>
          {mode==="signup" && (
            <div>
              <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 5px" }}>이름</p>
              <input value={name} onChange={e=>setName(e.target.value)} placeholder="홍길동"
                style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box" }} />
            </div>
          )}
          <div>
            <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 5px" }}>이메일</p>
            <input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="example@email.com"
              style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box" }} />
          </div>
          <div>
            <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 5px" }}>비밀번호</p>
            <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="6자 이상"
              onKeyDown={e=>{ if(e.key==="Enter") handle(); }}
              style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box" }} />
          </div>
        </div>
        {error && <p style={{ color:C.expense, fontSize:13, marginBottom:12, textAlign:"center" }}>{error}</p>}
        {mode==="login" && (
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12 }}>
            <input type="checkbox" id="remember" checked={rememberEmail}
              onChange={e=>setRememberEmail(e.target.checked)}
              style={{ width:16, height:16, accentColor:C.accent, cursor:"pointer" }} />
            <label htmlFor="remember" style={{ color:C.textMuted, fontSize:13, cursor:"pointer" }}>이메일 기억하기</label>
          </div>
        )}
        <button onClick={handle} disabled={loading}
          style={{ width:"100%", padding:"15px", borderRadius:12, border:"none", background:loading?C.border:C.accent, color:"#fff", fontSize:16, fontWeight:700, cursor:loading?"default":"pointer" }}>
          {loading?"처리 중...":mode==="login"?"로그인":"회원가입"}
        </button>
        <p style={{ color:C.textMuted, fontSize:11, textAlign:"center", marginTop:24 }}>v{APP_VERSION}</p>
      </div>
    </div>
  );
}

// ── 가족 설정 화면 ────────────────────────────────────────────
function FamilySetupScreen({ userId, onSetup, onSignOut }) {
  const [mode,       setMode]       = useState("choose");
  const [familyName, setFamilyName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error,      setError]      = useState("");
  const [loading,    setLoading]    = useState(false);

  const handleCreate = async () => {
    if (!familyName.trim()) return;
    const token = localStorage.getItem("sb_token"); // 클릭 시점에 최신 토큰 읽기
    if (!token) { setError("로그인이 필요해요"); return; }
    setError(""); setLoading(true);
    try {
      // 1) 가족 생성
      const families = await sb.insert("families", { name: familyName }, token);

      // 응답이 오류 객체인지 확인
      if (families?.code || families?.error || families?.message) {
        throw new Error(families.message || families.error || "가족 생성 실패");
      }

      const family = Array.isArray(families) ? families[0] : families;
      const familyId = family?.id;
      if (!familyId) throw new Error("가족 생성에 실패했어요. 잠시 후 다시 시도해주세요");

      // 2) 프로필에 family_id 업데이트
      await sb.update("profiles", { family_id: familyId, name: familyName, role: "owner" }, { id: userId }, token);

      // 3) 혹시 프로필이 없으면 insert
      const checkProfile = await sb.select("profiles", `id=eq.${userId}`, token);
      if (!checkProfile?.length) {
        await sb.insert("profiles", { id: userId, family_id: familyId, name: familyName, role: "owner" }, token);
      }

      // 4) 기본 카테고리 시드
      await sb.rpc("seed_default_categories", { p_family_id: familyId }, token);
      onSetup(familyId);
    } catch(e) { setError(e.message); }
    setLoading(false);
  };

  const handleJoin = async () => {
    if (inviteCode.length !== 6) return;
    const token = localStorage.getItem("sb_token"); // 클릭 시점에 최신 토큰 읽기
    if (!token) { setError("로그인이 필요해요"); return; }
    setError(""); setLoading(true);
    try {
      const families = await sb.select("families", `invite_code=eq.${inviteCode.toUpperCase()}`, token);
      if (!families?.length) throw new Error("초대코드가 올바르지 않아요");
      const family = families[0];

      // 프로필에 family_id 업데이트 (승인 대기)
      await sb.update("profiles", { family_id: family.id, role: "member", is_approved: false }, { id: userId }, token);

      // 혹시 프로필 없으면 insert
      const checkProfile = await sb.select("profiles", `id=eq.${userId}`, token);
      if (!checkProfile?.length) {
        await sb.insert("profiles", { id: userId, family_id: family.id, role: "member", is_approved: false }, token);
      }

      onSetup(family.id);
    } catch(e) { setError(e.message); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"24px" }}>
      <div style={{ width:"100%", maxWidth:380 }}>
        {/* 로그아웃 버튼 */}
        <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:24 }}>
          <button onClick={onSignOut}
            style={{ padding:"8px 14px", borderRadius:10, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:13, cursor:"pointer" }}>
            로그아웃
          </button>
        </div>

        <div style={{ textAlign:"center", marginBottom:32 }}>
          <div style={{ fontSize:44, marginBottom:12 }}>👨‍👩‍👧</div>
          <h2 style={{ color:C.text, fontSize:22, fontWeight:800, margin:"0 0 6px" }}>가족을 설정해요</h2>
          <p style={{ color:C.textMuted, fontSize:14, margin:0 }}>초대코드로 가족에 참여하세요</p>
        </div>
        {mode==="choose" && (
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <button onClick={()=>setMode("join")}
              style={{ padding:"18px", borderRadius:14, border:`2px solid ${C.accent}`, background:C.accentSoft, color:C.accent, fontSize:15, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:10 }}>
              <span style={{ fontSize:22 }}>🔑</span> 초대코드로 참여
            </button>
          </div>
        )}
        {mode==="create" && (
          <div>
            <button onClick={()=>setMode("choose")} style={{ color:C.accent, fontSize:13, background:"transparent", border:"none", cursor:"pointer", marginBottom:20 }}>← 뒤로</button>
            <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>가족 이름</p>
            <input value={familyName} onChange={e=>setFamilyName(e.target.value)} placeholder="예) 김씨 가족"
              style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:15, boxSizing:"border-box", marginBottom:16 }} />
            {error && <p style={{ color:C.expense, fontSize:13, marginBottom:12 }}>{error}</p>}
            <button onClick={handleCreate} disabled={loading}
              style={{ width:"100%", padding:"15px", borderRadius:12, border:"none", background:familyName.trim()?C.accent:C.border, color:"#fff", fontSize:16, fontWeight:700, cursor:"pointer" }}>
              {loading?"생성 중...":"가족 만들기"}
            </button>
          </div>
        )}
        {mode==="join" && (
          <div>
            <button onClick={()=>setMode("choose")} style={{ color:C.accent, fontSize:13, background:"transparent", border:"none", cursor:"pointer", marginBottom:20 }}>← 뒤로</button>
            <p style={{ color:C.textMuted, fontSize:12, margin:"0 0 6px" }}>초대코드 (6자리)</p>
            <input value={inviteCode} onChange={e=>setInviteCode(e.target.value.toUpperCase())} placeholder="AB12CD" maxLength={6}
              style={{ width:"100%", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:20, fontWeight:700, boxSizing:"border-box", marginBottom:16, textAlign:"center", letterSpacing:4, fontFamily:"'DM Mono',monospace" }} />
            {error && <p style={{ color:C.expense, fontSize:13, marginBottom:12 }}>{error}</p>}
            <button onClick={handleJoin} disabled={loading}
              style={{ width:"100%", padding:"15px", borderRadius:12, border:"none", background:inviteCode.length===6?C.accent:C.border, color:"#fff", fontSize:16, fontWeight:700, cursor:"pointer" }}>
              {loading?"확인 중...":"참여하기"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 메인 앱 ──────────────────────────────────────────────────
export default function App() {
  const [token,       setToken]       = useState(() => localStorage.getItem("sb_token"));
  const [authUser,    setAuthUser]    = useState(null);
  const [profile,     setProfile]     = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [activeTab,   setActiveTab]   = useState("home");
  const [transactions, setTransactionsLocal] = useState(INIT_TRANSACTIONS);
  const [recurring,    setRecurringLocal]    = useState(INIT_RECURRING);
  const [budgets,      setBudgetsLocal]      = useState({
    totalEnabled: false, total: 0,
    categories: {},
  });
  const [allCategories, setAllCategories] = useState([]);
  const [dataReady, setDataReady] = useState(false); // 서버에서 최신 데이터 로딩이 한 번 끝났는지 (AI 분석 시작 신호)
  const [showAddSheet, setShowAddSheet] = useState(false); // 하단 ＋ 버튼 → 빠른 입력 시트
  const [showAiWindow, setShowAiWindow] = useState(false); // 시트의 AI·사진·묶음 버튼 → 입력 창
  const [toast, setToast] = useState(null); // {name, count}
  const [highlightIds, setHighlightIds] = useState(new Set());
  const now = new Date();

  // ── DB 데이터 로드 ────────────────────────────────────────
  const _loadAll = async (fid, tok) => {
    try {
      const nowDate = new Date();
      const ym = localMonthStr(nowDate);

      // ── Phase 1: 독립적인 4개 호출 동시 실행 ──────────────────
      const [txData, recData, bData, catData] = await Promise.all([
        sb.select("transactions",
          `family_id=eq.${fid}&parent_id=is.null&order=date.desc,created_at.desc`, tok),
        sb.select("recurring_transactions",
          `family_id=eq.${fid}&order=day_of_month.asc`, tok),
        sb.select("budgets",
          `family_id=eq.${fid}&year_month=eq.${ym}`, tok),
        sb.select("categories",
          `family_id=eq.${fid}&order=sort_order.asc`, tok),
      ]);

      // ── Phase 2: txData 의존 처리 ──────────────────────────────
      const groups = (txData||[]).filter(t=>t.is_group);
      let cm = {};
      if (groups.length > 0) {
        const kids = await sb.select("transactions",
          `parent_id=in.(${groups.map(g=>g.id).join(",")})&order=date.asc`, tok);
        (kids||[]).forEach(c=>{ if(!cm[c.parent_id])cm[c.parent_id]=[]; cm[c.parent_id].push(c); });
      }
      const txFmt = (txData||[]).map(t=>t.is_group?{...t,children:cm[t.id]||[],child_count:(cm[t.id]||[]).length}:t);
      if (txFmt.length>0) setTransactionsLocal(txFmt);
      let finalTxFmt = txFmt; // 캐시용 최종 상태 추적

      // budgets 처리
      const budgetState = bData?.length ? {
        totalEnabled: bData[0].total_enabled, total: bData[0].total||0, categories: bData[0].categories||{}
      } : null;
      if (budgetState) setBudgetsLocal(budgetState);

      // categories 처리 — 부모(고정비/변동비) 이름도 함께 매핑
      const parentNameMap = {};
      (catData||[]).filter(c=>c.is_parent).forEach(p=>{ parentNameMap[p.id]=p.name; });
      const catFormatted = catData ? catData
        .filter(c => !c.is_parent)
        .map(c => ({ id:c.id, name:c.name, icon:c.icon, color:c.color, type:c.type, parentId:c.parent_id, parentName: parentNameMap[c.parent_id] || null })) : [];
      if (catFormatted.length) setAllCategories(catFormatted);

      // ── Phase 3: recData 의존 처리 (자동생성) ─────────────────
      if (recData?.length) {
        setRecurringLocal(recData);

        const year = nowDate.getFullYear();
        const month = nowDate.getMonth()+1;

        for (const rec of recData) {
          if (!rec.is_active) continue;
          if (rec.last_generated_month === ym) continue;

          if (rec.amount_type === "fixed" && rec.amount) {
            const maxDay = new Date(year, month, 0).getDate();
            const day = Math.min(rec.day_of_month, maxDay);
            const dateStr = `${ym}-${String(day).padStart(2,"0")}`;

            const alreadyExists = (txData||[]).some(t=>
              t.memo === `${rec.icon||""} ${rec.name} (정기)`.trim() &&
              t.date?.startsWith(ym)
            );
            if (alreadyExists) {
              await sb.update("recurring_transactions", { last_generated_month: ym }, { id: rec.id }, tok).catch(()=>{});
              continue;
            }

            try {
              await sb.insert("transactions", {
                family_id: fid, user_id: rec.user_id || null,
                type: "expense", amount: rec.amount,
                memo: `${rec.icon||""} ${rec.name} (정기)`.trim(),
                date: dateStr, category: rec.category || "기타",
                is_group: false,
              }, tok);
              await sb.update("recurring_transactions", { last_generated_month: ym, status: "registered" }, { id: rec.id }, tok);
            } catch(e) { console.log("정기지출 자동생성 실패:", rec.name, e.message); }

          } else if (rec.amount_type === "variable") {
            await sb.update("recurring_transactions", { status: "need_input" }, { id: rec.id }, tok).catch(()=>{});
            setRecurringLocal(prev => prev.map(r => r.id===rec.id ? {...r, status:"need_input"} : r));
          }
        }

        // 자동생성 후 거래내역 새로 로드
        const txDataFresh = await sb.select("transactions",
          `family_id=eq.${fid}&parent_id=is.null&order=date.desc,created_at.desc`, tok);
        if (txDataFresh?.length) {
          finalTxFmt = txDataFresh.map(t=>t.is_group?{...t,children:cm[t.id]||[],child_count:(cm[t.id]||[]).length}:t);
          setTransactionsLocal(finalTxFmt);
        }
      }

      // ── Phase 4: 토스트 감지 (txData 의존) ────────────────────
      const myUserId = localStorage.getItem("sb_user_id");
      const lastCheck = localStorage.getItem("last_check_time");
      const checkFrom = lastCheck ? Number(lastCheck) : Date.now() - 60 * 60 * 1000;
      if (myUserId && txData?.length) {
        const newByOther = (txData||[]).filter(t =>
          t.user_id && t.user_id !== myUserId &&
          t.created_at && new Date(t.created_at).getTime() > checkFrom
        );
        if (newByOther.length > 0) {
          try {
            const pData = await sb.select("profiles", `id=eq.${newByOther[0].user_id}`, tok);
            const otherName = pData?.[0]?.name || "상대방";
            const newIds = new Set(newByOther.map(t=>t.id));
            setHighlightIds(newIds);
            setToast({ name: otherName, count: newByOther.length, ids: [...newIds] });
            setTimeout(() => setHighlightIds(new Set()), 5000);
            setTimeout(() => setToast(null), 4000);
          } catch(e) {}
        }
      }
      localStorage.setItem("last_check_time", String(Date.now()));

      // ── 캐시 저장 (다음 진입 시 즉시 표시용) ──────────────────
      try {
        localStorage.setItem("app_cache", JSON.stringify({
          fid,
          userId: myUserId,
          cachedAt: Date.now(),
          transactions: finalTxFmt,
          recurring: recData || [],
          budgets: budgetState,
          allCategories: catFormatted,
        }));
      } catch(e) { /* 저장 실패 무시 (용량 초과 등) */ }

    } catch(e) { ; }
    finally { setDataReady(true); }
  };

  // ── 앱 시작 시 1번만 실행 ─────────────────────────────────
  useEffect(() => {
    (async () => {
      let tok = localStorage.getItem("sb_token");
      if (!tok) { setAuthLoading(false); setProfileLoading(false); return; }

      // ① 캐시 즉시 복원 — 인증 확인 전에 미리 화면 채우기
      let cachedFid = null;
      let cachedUserId = null;
      try {
        const cachedStr = localStorage.getItem("app_cache");
        if (cachedStr) {
          const cache = JSON.parse(cachedStr);
          cachedFid    = cache.fid;
          cachedUserId = cache.userId;
          if (cache.transactions?.length)  setTransactionsLocal(cache.transactions);
          if (cache.recurring?.length)     setRecurringLocal(cache.recurring);
          if (cache.budgets)               setBudgetsLocal(cache.budgets);
          if (cache.allCategories?.length) setAllCategories(cache.allCategories);
        }
      } catch(e) {}

      setProfileLoading(true);
      try {
        // 토큰 유효성 확인
        let user = await sb.getUser(tok);

        // 토큰 만료 시 refresh_token으로 자동 갱신
        if (user.error || !user.id) {
          const refreshTok = localStorage.getItem("sb_refresh_token");
          if (refreshTok) {
            const refreshed = await sb.refreshToken(refreshTok);
            if (refreshed.access_token) {
              tok = refreshed.access_token;
              localStorage.setItem("sb_token", tok);
              if (refreshed.refresh_token) localStorage.setItem("sb_refresh_token", refreshed.refresh_token);
              user = await sb.getUser(tok);
            } else {
              localStorage.removeItem("sb_token");
              localStorage.removeItem("sb_refresh_token");
              localStorage.removeItem("app_cache");
              setAuthLoading(false); setProfileLoading(false); return;
            }
          } else {
            localStorage.removeItem("sb_token");
            localStorage.removeItem("app_cache");
            setAuthLoading(false); setProfileLoading(false); return;
          }
        }
        setToken(tok);
        setAuthUser(user);
        if (user?.id) localStorage.setItem("sb_user_id", user.id);

        // ② 캐시가 동일 유저/가족 → 즉시 앱 표시 후 백그라운드 갱신
        if (cachedFid && cachedUserId === user.id) {
          setProfile({ id: user.id, family_id: cachedFid, role: "member", is_approved: true });
          setAuthLoading(false);
          setProfileLoading(false);
          // 프로필 최신화 (백그라운드)
          sb.select("profiles", `id=eq.${user.id}`, tok)
            .then(pList => { if (pList?.length) setProfile(pList[0]); })
            .catch(() => {});
          // 데이터 최신화 (백그라운드, await 없음)
          _loadAll(cachedFid, tok);
          return;
        }

        // ③ 캐시 없음 → 기존 방식 (프로필 + _loadAll 대기)
        const pList = await sb.select("profiles", `id=eq.${user.id}`, tok);
        if (pList?.length) {
          setProfile(pList[0]);
          if (pList[0].family_id) {
            await _loadAll(pList[0].family_id, tok);
          }
        } else {
          // 프로필 없으면 자동 생성
          try {
            await sb.insert("profiles", {
              id:   user.id,
              name: user.email?.split("@")[0] || "사용자",
              role: "member",
            }, tok);
            const newProfile = await sb.select("profiles", `id=eq.${user.id}`, tok);
            if (newProfile?.length) setProfile(newProfile[0]);
            else setProfile({ id: user.id, family_id: null });
          } catch(e) {
            setProfile({ id: user.id, family_id: null });
          }
        }
      } catch(e) {
        setProfile({ id: null, family_id: null });
      }
      setAuthLoading(false);
      setProfileLoading(false);
    })();
  }, []);

  const addTransactions = useCallback(async (items) => {
    setTransactionsLocal(prev=>[...items,...prev].sort((a,b)=>b.date.localeCompare(a.date)));
    const tok = localStorage.getItem("sb_token");
    if (!tok) return;
    try {
      const user = await sb.getUser(tok);
      if (!user?.id) return;
      const pList = await sb.select("profiles",`id=eq.${user.id}`,tok);
      let cp = pList?.[0];
      // 프로필 없으면 자동 생성
      if (!cp) {
        await sb.insert("profiles", {
          id: user.id,
          name: user.email?.split("@")[0] || "사용자",
          role: "member",
        }, tok);
        const newP = await sb.select("profiles",`id=eq.${user.id}`,tok);
        cp = newP?.[0];
      }
      if (!cp?.family_id) {
 return; }
      for (const item of items) {
        const row = {
          family_id:cp.family_id, user_id:cp.id,
          type:item.type, amount:item.amount,
          memo:item.memo, date:item.date,
          category:item.category, is_group:item.is_group||false,
        };
        const ins = await sb.insert("transactions", row, tok);
        const par = Array.isArray(ins)?ins[0]:ins;
        // 로컬에 임시로 넣어둔 id("tx_xxxxx")를 DB가 발급한 진짜 UUID로 교체
        // — 안 바꾸면 새로고침 전까지 수정/삭제 시 UUID 형식 오류가 남
        if (par?.id) {
          const realId = par.id;
          setTransactionsLocal(prev => prev.map(t => t.id===item.id ? { ...t, id: realId } : t));
        }
        if (item.is_group && item.children?.length && par?.id) {
          const insertedKids = await sb.insert("transactions",
            item.children.map(c=>({
              family_id:cp.family_id, user_id:cp.id, parent_id:par.id,
              type:c.type||"expense", amount:c.amount, memo:c.memo,
              date:c.date||item.date, category:c.category, is_group:false,
            })), tok);
          // 하위 항목들도 임시 id → 실제 UUID로 교체
          if (Array.isArray(insertedKids) && insertedKids.length === item.children.length) {
            setTransactionsLocal(prev => prev.map(t => {
              if (t.id !== par.id) return t;
              return {
                ...t,
                children: t.children.map((c, idx) => ({ ...c, id: insertedKids[idx]?.id || c.id })),
              };
            }));
          }
        }
      }
    } catch(e) { /* 저장 실패 무시 */ }
  }, []);

  const setTransactions = useCallback((updater) => {
    setTransactionsLocal(prev=>typeof updater==="function"?updater(prev):updater);
  }, []);

  const setRecurring = useCallback((updater) => {
    setRecurringLocal(prev=>typeof updater==="function"?updater(prev):updater);
  }, []);

  const setBudgets = useCallback(async (nb) => {
    setBudgetsLocal(nb);
    const tok = localStorage.getItem("sb_token");
    if (!tok || !profile?.family_id) return;
    try {
      await sb.upsert("budgets",{
        family_id:profile.family_id, year_month:localMonthStr(),
        total:nb.total, total_enabled:nb.totalEnabled, categories:nb.categories,
      },"family_id,year_month",tok);
    } catch(e) { ; }
  }, [profile]);

  const handleSignOut = async () => {
    const tok = localStorage.getItem("sb_token");
    if (tok) await sb.signOut(tok);
    localStorage.removeItem("sb_token");
    setToken(null); setAuthUser(null); setProfile(null);
    setTransactionsLocal(INIT_TRANSACTIONS);
    setDataReady(false);
    localStorage.removeItem("ai_analysis");
  };

  // 백그라운드 5분+ 후 포커스 복귀 시 재로드
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const lastLoad = localStorage.getItem("last_load_time");
      const fid = profile?.family_id;
      const tok = localStorage.getItem("sb_token");
      if (!fid || !tok) return;
      if (!lastLoad || Date.now() - Number(lastLoad) > 5 * 60 * 1000) {
        localStorage.setItem("last_load_time", String(Date.now()));
        _loadAll(fid, tok);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [profile?.family_id]);

  // standalone(홈화면 아이콘) 모드 — pull-to-refresh 직접 구현
  useEffect(() => {
    const isStandalone = window.navigator.standalone ||
      window.matchMedia("(display-mode: standalone)").matches;
    if (!isStandalone) return;

    let startY = 0;
    let pulling = false;
    const THRESHOLD = 140;

    // 터치 시작 — 스크롤 맨 위일 때만 감지
    const getScrollTop = (target) => {
      let el = target;
      while (el && el !== document.body) {
        const style = window.getComputedStyle(el);
        if (style.overflowY === "auto" || style.overflowY === "scroll") {
          return el.scrollTop;
        }
        el = el.parentElement;
      }
      return window.scrollY || 0;
    };

    const onTouchStart = (e) => {
      pulling = false;
      startY = 0;
      const scrollTop = getScrollTop(e.target);
      if (scrollTop <= 0) {
        startY = e.touches[0].clientY;
      }
    };

    const onTouchMove = (e) => {
      if (!startY) return;
      const diff = e.touches[0].clientY - startY;
      if (diff > 30) {
        pulling = true;
      }
    };

    const onTouchEnd = (e) => {
      if (pulling && startY) {
        const diff = (e.changedTouches[0]?.clientY || startY) - startY;
        if (diff >= THRESHOLD) {
          setTimeout(() => window.location.reload(), 100);
          return;
        }
      }
      pulling = false;
      startY = 0;
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove",  onTouchMove,  { passive: true });
    document.addEventListener("touchend",   onTouchEnd,   { passive: true });

    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove",  onTouchMove);
      document.removeEventListener("touchend",   onTouchEnd);
    };
  }, []);

  // ── 로딩 중 ───────────────────────────────────────────────
  if (authLoading || profileLoading) return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", flexDirection:"column", gap:16 }}>
      <div style={{ fontSize:40 }}>🏡</div>
      <div style={{ width:32, height:32, border:`3px solid ${C.border}`, borderTopColor:C.accent, borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg);}}`}</style>
    </div>
  );

  // ── 미로그인 ──────────────────────────────────────────────
  if (!token) return (
    <AuthScreen onAuth={async (tok, user, refreshTok) => {
      if (!tok || !user?.id) return; // 방어코드
      localStorage.setItem("sb_token", tok);
      if (refreshTok) localStorage.setItem("sb_refresh_token", refreshTok);
      setToken(tok); setAuthUser(user);
      setProfileLoading(true);
      try {
        const pList = await sb.select("profiles", `id=eq.${user.id}`, tok);
        if (pList?.length) {
          setProfile(pList[0]);
          if (pList[0].family_id) await _loadAll(pList[0].family_id, tok);
        } else {
          await sb.insert("profiles", {
            id: user.id,
            name: user.email?.split("@")[0] || "사용자",
            role: "member",
          }, tok);
          const newP = await sb.select("profiles", `id=eq.${user.id}`, tok);
          setProfile(newP?.length ? newP[0] : { id: user.id, family_id: null });
        }
      } catch(e) {
        setProfile({ id: user.id, family_id: null });
      }
      setProfileLoading(false);
    }} />
  );

  // ── 가족 없음 ─────────────────────────────────────────────
  if (!profile?.family_id) return (
    <FamilySetupScreen
      userId={profile?.id || authUser?.id}
      onSignOut={handleSignOut}
      onSetup={async (familyId) => {
        const tok = localStorage.getItem("sb_token");
        const uid = profile?.id || authUser?.id;
        const pList = await sb.select("profiles", `id=eq.${uid}`, tok);
        if (pList?.length) setProfile(pList[0]);
        else setProfile(p=>({...p, family_id:familyId}));
        await _loadAll(familyId, tok);
      }}
    />
  );

  // 승인 대기 화면
  if (profile?.family_id && !profile?.is_approved) return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"24px" }}>
      <div style={{ width:"100%", maxWidth:380, textAlign:"center" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>⏳</div>
        <h2 style={{ color:C.text, fontSize:22, fontWeight:800, margin:"0 0 10px" }}>승인 대기 중이에요</h2>
        <p style={{ color:C.textMuted, fontSize:14, lineHeight:1.7, margin:"0 0 32px" }}>
          관리자가 참여를 승인하면 입장할 수 있어요. 관리자에게 승인을 요청해주세요!
        </p>
        <button onClick={async () => {
          const tok = localStorage.getItem("sb_token");
          const uid = profile?.id || authUser?.id;
          const pList = await sb.select("profiles", `id=eq.${uid}`, tok);
          if (pList?.length) {
            setProfile(pList[0]);
            if (!pList[0].is_approved) {
              alert("아직 승인 전이에요. 관리자에게 다시 한번 요청해보세요! 😊");
            }
          }
        }}
          style={{ width:"100%", padding:"15px", borderRadius:12, border:`1px solid ${C.border}`, background:C.surface, color:C.accent, fontSize:15, fontWeight:700, cursor:"pointer", marginBottom:12 }}>
          승인 확인하기
        </button>
        <button onClick={async () => {
          const tok = localStorage.getItem("sb_token");
          const uid = profile?.id || authUser?.id;
          await sb.update("profiles", { family_id: null, is_approved: false }, { id: uid }, tok);
          setProfile(p => ({ ...p, family_id: null, is_approved: false }));
        }}
          style={{ width:"100%", padding:"15px", borderRadius:12, border:`1px solid ${C.border}`, background:"transparent", color:C.expense, fontSize:14, fontWeight:600, cursor:"pointer", marginBottom:12 }}>
          승인 대기 취소
        </button>
        <button onClick={handleSignOut}
          style={{ width:"100%", padding:"15px", borderRadius:12, border:"none", background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer" }}>
          로그아웃
        </button>
      </div>
    </div>
  );

  // 탭 이동 시 열려 있는 입력 시트/창도 닫음 (AI 입력 창에서 저장하면 내역 탭으로 이동하며 닫힘)
  const goTab = (t) => { setActiveTab(t); setShowAddSheet(false); setShowAiWindow(false); };
  const plusOpen = showAddSheet || showAiWindow;

  const ctx = {
    transactions, setTransactions, recurring, setRecurring,
    addTransactions, activeTab, setActiveTab: goTab,
    budgets, setBudgets, token, profile, setProfile, authUser, handleSignOut,
    allCategories, setAllCategories,
    highlightIds, setHighlightIds,
    dataReady,
  };

  return (
    <AppContext.Provider value={ctx}>
      <style>{`
        @keyframes fadeIn { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:translateY(0); } }
        .tab-fade { animation: fadeIn 0.25s ease; }
      `}</style>
      <div style={{ maxWidth:430, margin:"0 auto", minHeight:"100vh", background:C.bg, fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif", overflowX:"hidden" }}>
        <div key={activeTab} className="tab-fade" style={{ minHeight:"calc(100vh - 70px)", overflowY:"auto" }}>
          {activeTab==="home"         && <HomeScreen />}
          {activeTab==="transactions" && <TransactionsScreen />}
          {activeTab==="stats"        && <StatsScreen />}
          {activeTab==="settings"     && <SettingsScreen />}
        </div>

        {/* 토스트 알림 */}
        {toast && (
          <div onClick={()=>{ setActiveTab("transactions"); setToast(null); }}
            style={{ position:"fixed", bottom:90, left:"50%", transform:"translateX(-50%)",
              width:"calc(100% - 32px)", maxWidth:398,
              background:C.surface, borderRadius:16, padding:"14px 18px",
              display:"flex", justifyContent:"space-between", alignItems:"center",
              zIndex:9999, cursor:"pointer",
              boxShadow:"0 4px 24px rgba(0,0,0,0.12)",
              border:`1px solid ${C.border}` }}>
            <div style={{ display:"flex", alignItems:"center", gap:10 }}>
              <span style={{ fontSize:20 }}>🔔</span>
              <div>
                <p style={{ color:C.text, fontSize:13, fontWeight:600, margin:0 }}>{toast.name}이(가) {toast.count}건 입력했어요</p>
                <p style={{ color:C.textMuted, fontSize:11, margin:"2px 0 0" }}>탭해서 확인하기</p>
              </div>
            </div>
            <span style={{ color:C.accent, fontSize:13, fontWeight:700 }}>보기 →</span>
          </div>
        )}

        <div style={{ position:"fixed", bottom:0, left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:430, background:"rgba(245,246,250,0.95)", backdropFilter:"blur(16px)", borderTop:`1px solid ${C.border}`, zIndex:100, paddingBottom:"env(safe-area-inset-bottom, 16px)" }}>
          {activeTab==="stats" && (
            <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"5px 0 2px", borderBottom:`1px solid ${C.border}` }}>
              <span style={{ fontSize:11, color:C.accent, fontWeight:600 }}>{now.getFullYear()}년 {now.getMonth()+1}월 기준</span>
              <span style={{ fontSize:10, color:C.textMuted }}>· 이달 통계</span>
            </div>
          )}
          <div style={{ display:"flex", alignItems:"center", height:56 }}>
            {TABS.map(tab=>(
              <button key={tab.id} onClick={()=>{ if (tab.id==="input") setShowAddSheet(true); else setActiveTab(tab.id); }}
                style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:2, border:"none", background:"transparent", cursor:"pointer", padding:"6px 0" }}>
                {tab.id==="input"
                  ? <div style={{ width:46, height:46, borderRadius:15, background:plusOpen?C.accent:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24, fontWeight:300, color:plusOpen?"#fff":C.accent, boxShadow:plusOpen?`0 4px 14px ${C.accent}66`:"none", transform:plusOpen?"scale(1.05)":"scale(1)", transition:"all 0.2s" }}>＋</div>
                  : <>
                      <span style={{ fontSize:activeTab===tab.id?22:19, filter:activeTab===tab.id?"none":"grayscale(1) opacity(0.45)", transition:"all 0.2s", lineHeight:1 }}>{tab.icon}</span>
                      <span style={{ fontSize:9, color:activeTab===tab.id?C.accent:C.textMuted, fontWeight:activeTab===tab.id?700:400, transition:"color 0.2s" }}>{tab.label}</span>
                    </>
                }
              </button>
            ))}
          </div>
        </div>

        {/* 하단 ＋ 버튼 → 빠른 입력 시트 / AI·사진·묶음 입력 창 */}
        {showAddSheet && (
          <QuickAddSheet onClose={()=>setShowAddSheet(false)} onOpenAi={()=>{ setShowAddSheet(false); setShowAiWindow(true); }} />
        )}
        {showAiWindow && <AiInputWindow onClose={()=>setShowAiWindow(false)} />}
      </div>
    </AppContext.Provider>
  );
}
