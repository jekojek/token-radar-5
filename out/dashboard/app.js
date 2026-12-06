/* Radar-10 dashboard: renders window.RADAR, recomputes via model.js. */
(function(){
'use strict';
var D=window.RADAR;
var app=document.getElementById('app');
if(!D||!Array.isArray(D.rows)||!D.fit||!D.odds||!D.coverage||!D.checks){
  app.innerHTML='<div style="padding:24px;font:14px sans-serif;color:#e8a33d">Radar-10 could not load: the board data (data.js) is missing or incomplete. Reload the page; if it persists, the build output is broken.</div>';
  return;
}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function $c(n){var a=Math.abs(n);if(a>=1e9)return '$'+(n/1e9).toFixed(2)+'B';if(a>=1e6)return '$'+(n/1e6).toFixed(1)+'M';if(a>=1e3)return '$'+(n/1e3).toFixed(1)+'K';return '$'+n.toFixed(n<10?2:0);}
function $e(n){return '$'+Math.round(n).toLocaleString('en-US');}
function $d(n){return (n<0?'-$':'$')+Math.abs(n).toFixed(2);}
function $s(n){return (n<0?'-$':'$')+Math.abs(Math.round(n)).toLocaleString('en-US');}
function pct(x){return (x*100).toFixed(x<0.1?1:0)+'%';}
function xm(x){if(!isFinite(x)||x<=0)return '—';if(x>=1000)return '×'+Math.round(x).toLocaleString('en-US');if(x>=100)return '×'+Math.round(x);if(x>=10)return '×'+x.toFixed(1);if(x>=1)return '×'+x.toFixed(2);if(x>=0.01)return '×'+x.toFixed(3);return '×'+x.toFixed(4);}
function num(n){return Math.round(n).toLocaleString('en-US');}
function chg(x){if(x==null)return '—';return (x>0?'+':'')+x.toFixed(1)+'%';}
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}
function sec(title,right){var s=el('section','sec');var h=el('h2',null,esc(title)+(right?'<span class="r">'+right+'</span>':''));s.appendChild(h);return s;}
function tbl(cols,rows,plain,rowAttr){
  var t=el('table',plain?'plain':'');
  var h='<thead><tr>';
  for(var i=0;i<cols.length;i++)h+='<th'+(cols[i][2]?' class="num"':'')+'>'+cols[i][0]+'</th>';
  h+='</tr></thead><tbody>';
  var b='';
  for(var j=0;j<rows.length;j++){var r=rows[j];
    b+='<tr'+(rowAttr?rowAttr(r):'')+'>';
    for(var k=0;k<cols.length;k++){var c=cols[k];var v=typeof c[1]==='function'?c[1](r):r[c[1]];
      b+='<td'+(c[2]?' class="num"':'')+'>'+(v==null?'—':v)+'</td>';}
    b+='</tr>';}
  t.innerHTML=h+b+'</tbody>';return t;
}
function chn(r){return esc(r.chains[0]||'—')+(r.chains.length>1?' +'+(r.chains.length-1):'');}
function verdictCls(v){return 'verdict '+v;}
function verdictHtml(v){return '<span class="'+verdictCls(v)+'">'+v.toUpperCase()+'</span>';}

/* state */
var S={verdict:'all',cat:'',chain:'',q:'',sort:'rank',dir:1,ticket:10000,share:0.07,sel:null};
var M=null,refit=null,asOfMs=Date.parse(D.as_of+'T00:00:00Z'),cvRmse=D.fit.validation.fivefold.rmse_log10;
var farmCache={}; /* slug -> re-priced farm plan at the current ticket/share */
function reprice(){
  farmCache={};
  if(!M)return;
  for(var i=0;i<D.rows.length;i++){var r=D.rows[i];
    farmCache[r.slug]=M.farmPlan(r,r.model.comps_implied_usd,r.model.odds_2y,r.model.odds_2y_low,cvRmse,S.ticket,S.share);}
}
function farmOf(r){return farmCache[r.slug]||r.farm_plan;}
function filtered(){
  var q=S.q.trim().toLowerCase();
  var out=[];
  for(var i=0;i<D.rows.length;i++){var r=D.rows[i];var f=farmOf(r);
    if(S.verdict!=='all'&&f.verdict!==S.verdict)continue;
    if(S.cat&&r.category!==S.cat)continue;
    if(S.chain&&r.chains.indexOf(S.chain)<0)continue;
    if(q&&(r.name+' '+r.slug+' '+(r.category||'')).toLowerCase().indexOf(q)<0)continue;
    out.push(r);}
  var key=S.sort,dir=S.dir;
  var val=function(r){if(key==='rank')return r.rank;if(key==='implied')return r.implied_value_usd;if(key==='tvl')return r.tvl_usd;if(key==='odds')return r.model.odds_2y;if(key==='net')return farmOf(r).net_per_hour_usd;if(key==='name')return r.name;return r.rank;};
  out.sort(function(a,b){var x=val(a),y=val(b);return (x<y?-1:x>y?1:0)*dir;});
  return out;
}

/* header */
var wrap=el('div','wrap');
var head=el('header','top');
head.innerHTML='<div><h1>RADAR-10 <span class="amber">— the snapshot prices itself</span></h1>'+
 '<div class="sub">token-radar-01 · snapshot <b>'+esc(D.as_of)+'</b> · '+esc(D.source)+' · model <b>'+esc(D.model_version)+'</b> · '+
 num(D.coverage.snapshot_total)+' protocols · '+num(D.coverage.board)+' pre-token rows ranked by expected value</div></div>'+
 '<div class="meta">checksum <b>'+esc(D.checks.checksum_hex)+'</b><br>board total <b>'+$e(D.checks.totals_equal_usd)+'</b><br>as of '+esc(D.as_of)+'</div>';
wrap.appendChild(head);

/* KPI strip */
var curveRow=null;for(var i=0;i<D.term_tests.rows.length;i++)if(D.term_tests.rows[i].term==='curve')curveRow=D.term_tests.rows[i];
var coreTerms=['curve','category offsets','growth','maturity','chain','momentum'];
var vKeep=0;for(var j=0;j<D.term_tests.rows.length;j++){var tr=D.term_tests.rows[j];if(coreTerms.indexOf(tr.term)>=0&&tr.verdict==='keep')vKeep++;}
var oKeep=0;for(var k=0;k<D.odds_ladder.rows.length;k++)if(D.odds_ladder.rows[k].verdict==='keep')oKeep++;
var kpis=[
 ['Walk-forward miss','×'+D.range_honesty.wf_med,'flat ×'+curveRow.without_med_walk_forward+' · LOO ×'+D.range_honesty.loo_med],
 ['Range honesty',pct(D.range_honesty.wf_p50)+' · '+pct(D.range_honesty.wf_p80),'P50 · P80 in band, walk-forward (stated 50% · 80%) · LOO '+pct(D.range_honesty.loo_p50)+' · '+pct(D.range_honesty.loo_p80)],
 ['Token odds Brier',D.odds_test.loo.brier.toFixed(3),'LOO · WF '+D.odds_test.walk_forward.brier.toFixed(3)+' · base '+D.odds_test.loo.naive_brier.toFixed(3)+' / '+D.odds_test.walk_forward.naive_brier.toFixed(3)],
 ['Terms kept','value terms '+vKeep+' of 6<br>odds sets '+oKeep+' of 8','kept on two blind splits'],
 ['Worth farming',D.coverage.verdict_farm+' of '+D.coverage.board,D.coverage.verdict_marginal+' marginal · '+D.coverage.verdict_skip+' skip · $25/h bar, T-bill 4%'],
 ['Watchlist',D.coverage.watchlist_in_board+' / '+D.coverage.watchlist,D.coverage.snapshot_total+' protocols accounted, every one in exactly one group']
];
var kpiDiv=el('div','kpis');
var worthV=null,worthS=null; /* the "Worth farming" tile — updated live with the current ticket/share */
for(var ki=0;ki<kpis.length;ki++){var kp=kpis[ki];
  var tile=el('div','kpi','<div class="l">'+esc(kp[0])+'</div><div class="v">'+esc(kp[1]).replace(/&lt;br&gt;/g,'<br>')+'</div><div class="s">'+esc(kp[2])+'</div>');if(ki===3)tile.className+=' kpi2';
  if(ki===4){worthV=tile.querySelector('.v');worthS=tile.querySelector('.s');}
  kpiDiv.appendChild(tile);}
var kSec=sec('The board, at a glance','model '+esc(D.model_version)+' · snapshot '+esc(D.as_of));
kSec.appendChild(kpiDiv);
wrap.appendChild(kSec);
wrap.appendChild(el('div','formula','implied value = launch value × forward-2y odds'));
var ev=el('div','kpis');ev.style.gridTemplateColumns='repeat(3,1fr)';
ev.innerHTML='<div class="kpi"><div class="l">Value</div><div class="s">curve '+D.fit.intercept.toFixed(3)+' + '+D.fit.slope.toFixed(3)+'·log10 TVL</div></div>'+
 '<div class="kpi"><div class="l">Odds</div><div class="s">Brier '+D.odds_test.loo.brier.toFixed(3)+' / '+D.odds_test.walk_forward.brier.toFixed(3)+'</div></div>'+
 '<div class="kpi"><div class="l">Farm</div><div class="s">'+D.coverage.verdict_farm+' FARM · best $'+D.farm_top[0].net_per_hour_usd.toFixed(2)+'/h '+D.farm_top[0].verdict.toUpperCase()+'</div></div>';
var evF=ev.children[2].querySelector('.s');
wrap.appendChild(ev);

/* ledger */
var led=[
 ['watchlist',D.coverage.ledger_watchlist,'#e8a33d'],
 ['early (below $50M floor)',D.coverage.ledger_early,'#9a7ee8'],
 ['off-list (above floor)',D.coverage.ledger_offlist,'#4caf7d'],
 ['priced comps (fit set)',D.coverage.ledger_priced_comp,'#5b8dd9'],
 ['token recorded, no usable cap',D.coverage.ledger_recorded_no_cap,'#3a4a5e'],
 ['out: bridge',D.coverage.ledger_out_bridge,'#7a5a3a'],
 ['out: staking',D.coverage.ledger_out_staking,'#6a7a8a'],
 ['out: exchange',D.coverage.ledger_out_exchange,'#8a6a7a'],
 ['out: versioned',D.coverage.ledger_out_versioned,'#5a6a5a'],
 ['out: wrapped',D.coverage.ledger_out_wrapped,'#4a5a6a'],
 ['out: other',D.coverage.ledger_out_other,'#333333']
];
var lSec=sec('Protocol accounting — every protocol in exactly one group',num(D.coverage.snapshot_total)+' of '+num(D.coverage.snapshot_total));
var bar=el('div','ledger-bar');
var leg=el('div','ledger-leg');
for(var li=0;li<led.length;li++){var L=led[li];if(!L[1])continue;
  var seg=el('i',null);seg.style.width=(L[1]/D.coverage.snapshot_total*100)+'%';seg.style.background=L[2];seg.title=L[0]+': '+L[1];bar.appendChild(seg);
  leg.appendChild(el('span',null,'<span class="sw" style="background:'+L[2]+'"></span>'+esc(L[0])+' <b>'+num(L[1])+'</b>'));}
lSec.appendChild(bar);lSec.appendChild(leg);
lSec.appendChild(el('div','note','Board lanes: <b>'+num(D.coverage.board)+'</b> ranked + <b>'+num(D.coverage.styled_excluded)+'</b> styled out + <b>'+num(D.coverage.cex_versioned_excluded)+'</b> CEX/versioned + <b>'+num(D.coverage.live_anchors)+'</b> live anchors + <b>'+num(D.coverage.traded_no_positive_mcap)+'</b> traded, no mcap + <b>'+num(D.coverage.traded_mcap_positive_tvl_nonpositive)+'</b> traded, mcap, no TVL = <b>'+num(D.coverage.snapshot_total)+'</b>.'));
if(D.screening){var s10=D.screening.summary;
lSec.appendChild(el('div','note','Screening (DEX Screener, 6 Dec 2026): <b>'+s10.fit_pass+' of '+s10.fit_total+'</b> fit comparables pass, '+s10.fit_flagged+' flagged, '+s10.fit_no_data+' no data — the flags did not predict worse returns (see Traded anchors).'));}
wrap.appendChild(lSec);

/* checks strip */
var cSec=sec('Checks — recomputed in this browser, from the same model.js');
var checksEl=el('div','checks');
checksEl.innerHTML='<span>recomputing…</span>';
cSec.appendChild(checksEl);
cSec.appendChild(el('div','note','The page refits the curve and re-prices all '+num(D.coverage.board)+' rows with <b>model.js</b>; a row counts only when every component matches (money to the dollar, odds within 1e-9, verdict exactly).'));
wrap.appendChild(cSec);

/* farm top */
var fSec=sec('Highest net/hour — none meets FARM','deposit capped at 0.1% of TVL · 7% pool · 12 weeks · 3.5 h · T-bill 4%');
var farmWrap=el('div',null);
fSec.appendChild(farmWrap);
var farmNote=el('div','note','');
fSec.appendChild(farmNote);
wrap.appendChild(fSec);

/* evidence: fit */
var V=D.fit.validation;
function splitRow(label,s){return [label,s?s.rmse_log10.toFixed(4):'—',s?s.naive_rmse_log10.toFixed(4):'—',s?('×'+s.vs_naive.toFixed(2)):'—',s?s.mae_log10.toFixed(4):'—',s?s.bias_log10.toFixed(3):'—',s?pct(s.coverage_1dex):'—'];}
var eSec=sec('How the value is fitted','log10(mcap) = '+D.fit.intercept.toFixed(3)+' + '+D.fit.slope.toFixed(3)+' × log10(TVL) · n='+D.fit.n_fit+'/'+D.fit.n_clean+' · R² '+D.fit.r2.toFixed(2)+' (all comps '+D.fit.r2_all.toFixed(2)+')');
eSec.appendChild(tbl([
 ['Blind split',0],['RMSE dex',1,1],['Naive RMSE',2,1],['vs naive',3,1],['MAE dex',4,1],['Bias dex',5,1],['Within 1 dex',6,1]
],[splitRow('5-fold',V.fivefold),splitRow('Walk-forward',V.walk_forward),splitRow('Seeded holdout',V.holdout),splitRow('Leave-one-out',V.loo)],true));
eSec.appendChild(el('div','note','Blind splits are frozen (5-fold by hash, walk-forward at the median listing date, seeded holdout by hash). The naive baseline is the flat median mcap/TVL multiple; the shipped model is the curve plus shrunk category offsets only.'));
wrap.appendChild(eSec);

/* evidence: value ladder */
var vSec=sec('Value ladder — every term fitted and tested held-out twice','keep only if it wins a blind split by >0.002 dex without losing the other by >0.002');
vSec.appendChild(tbl([
 ['Term',0],['Walk-forward RMSE with → without',1],['Holdout RMSE with → without',2],['Typical miss LOO with → without',3],['Typical miss WF with → without',4],['Verdict',5]
],D.term_tests.rows.map(function(r){return [
 '<b>'+esc(r.term)+'</b><br><span class="sub2">'+esc(r.what)+'</span>',
 r.with_rmse_walk_forward.toFixed(4)+' → '+r.without_rmse_walk_forward.toFixed(4),
 r.with_rmse_holdout.toFixed(4)+' → '+r.without_rmse_holdout.toFixed(4),
 '×'+r.with_med_loo.toFixed(2)+' → ×'+r.without_med_loo.toFixed(2),
 '×'+r.with_med_walk_forward.toFixed(2)+' → ×'+r.without_med_walk_forward.toFixed(2),
 r.verdict==='keep'?'<span class="keep">KEEP</span>':r.verdict==='drop'?'<span class="drop">DROP</span>':'<span class="ctl">CONTROL</span>'
];}),true));
var noiseRow=null;for(var ni=0;ni<D.term_tests.rows.length;ni++)if(D.term_tests.rows[ni].term==='noise control')noiseRow=D.term_tests.rows[ni];
vSec.appendChild(el('div','note','"Typical miss" is 10^median|log10 error|, not the outlier-driven RMSE. Kept: curve, category offsets. Dropped: growth, maturity, chain, momentum. Two-week mean TVL ties the RMSE but loses the typical miss; seasoning is worse. The noise control (±5% deterministic noise) is expected to lose — and it does on both splits’ RMSE, though it wins the walk-forward typical miss by a hair (×'+(noiseRow?noiseRow.with_med_walk_forward.toFixed(2):'?')+' vs ×'+(noiseRow?noiseRow.without_med_walk_forward.toFixed(2):'?')+').'));
vSec.appendChild(tbl([
 ['Walk-forward cutoff',0],['Train / test',1,1],['RMSE',2,1],['Naive RMSE',3,1],['Typical miss',4,1]
],D.wf_cutoffs.map(function(w){return [esc(w.cutoff),w.n_train+' / '+w.n_test,w.rmse.toFixed(4),w.naive_rmse.toFixed(4),'×'+w.med.toFixed(2)];}),true));
vSec.appendChild(el('div','note','The shipped model beats the flat multiple at every cutoff.'));
wrap.appendChild(vSec);

/* evidence: odds */
var oSec=sec('Token odds — from the peers’ record',D.odds.n+' dated peers · logistic on ln(1+years), ln(TVL/$100M), 7-day growth, 2024+ cohort, category token share');
oSec.appendChild(tbl([
 ['Term set',0],['LOO log-loss (naive)',1,1],['LOO Brier (naive)',2,1],['Walk-forward log-loss (naive)',3,1],['WF Brier (naive)',4,1],['Verdict',5]
],D.odds_ladder.rows.map(function(r){return [
 '<b>'+esc(r.term)+'</b><br><span class="sub2">'+esc(r.what)+'</span>',
 r.loo_logloss.toFixed(3)+' ('+r.loo_naive_logloss.toFixed(3)+')',
 r.loo_brier.toFixed(3)+' ('+r.loo_naive_brier.toFixed(3)+')',
 r.wf_logloss.toFixed(3)+' ('+r.wf_naive_logloss.toFixed(3)+')',
 r.wf_brier.toFixed(3)+' ('+r.wf_naive_brier.toFixed(3)+')',
 r.verdict==='keep'?'<span class="keep">KEEP</span>':'<span class="drop">DROP</span>'
];}),true));
oSec.appendChild(el('div','note','A term set is kept when it improves or ties Brier on both splits (within 0.001) with log-loss within 0.005 on both, judged at full precision. The category share is recomputed from each split’s training rows — no test outcome leaks. The 20-pseudo shrink loses on the LOO Brier, so 50 is shipped. Beta: ['+D.odds.beta.map(function(b){return b.toFixed(3);}).join(', ')+'] · n='+D.odds.n+'.'));
var ot=D.odds_test;
oSec.appendChild(tbl([
 ['Odds held out',0],['Log-loss (naive)',1,1],['Brier (naive)',2,1],['n train / test',3,1]
],[['Leave-one-out',ot.loo.logloss.toFixed(3)+' ('+ot.loo.naive_logloss.toFixed(3)+')',ot.loo.brier.toFixed(3)+' ('+ot.loo.naive_brier.toFixed(3)+')',ot.loo.n_train+' / '+ot.loo.n_test],
   ['Walk-forward',ot.walk_forward.logloss.toFixed(3)+' ('+ot.walk_forward.naive_logloss.toFixed(3)+')',ot.walk_forward.brier.toFixed(3)+' ('+ot.walk_forward.naive_brier.toFixed(3)+')',ot.walk_forward.n_train+' / '+ot.walk_forward.n_test]],true));
var rh=D.range_honesty;
oSec.appendChild(tbl([
 ['Range honesty',0],['P25–P75 (stated 50%)',1,1],['P10–P90 (stated 80%)',2,1],['Within ×3',3,1],['Typical miss',4,1],['n',5,1]
],[['Leave-one-out',pct(rh.loo_p50),pct(rh.loo_p80),pct(rh.loo_within_3x),'×'+rh.loo_med,rh.n_loo],
   ['Walk-forward',pct(rh.wf_p50),pct(rh.wf_p80),pct(rh.wf_within_3x),'×'+rh.wf_med,rh.n_wf]],true));
oSec.appendChild(el('div','note','Bands are ±0.674 and ±1.282 residual sigmas (the 5-fold RMSE) around the model at the point odds; the low end uses −1σ and the lower odds bound. Walk-forward P50 58% and P80 84% are slightly over-covered — the safe side for a low end.'));
oSec.appendChild(tbl([
 ['Years listed',0],['Peers',1,1],['Token rate',2,1]
],D.odds.record_by_years.map(function(r){return [esc(r.label),r.n,pct(r.token_rate)];}),true));
oSec.appendChild(el('div','note','The token rate rises with time listed — 0–1 yr '+pct(D.odds.record_by_years[0].token_rate)+', 1–2 yr '+pct(D.odds.record_by_years[1].token_rate)+', 2–3 yr '+pct(D.odds.record_by_years[2].token_rate)+', 3+ yr '+pct(D.odds.record_by_years[3].token_rate)+' — so forward-2y odds are highest for young protocols and mostly fall as the wait lengthens. Undated protocols take the median listed age ('+D.odds.undated_age_days+' days → '+pct(D.odds.undated_odds)+'). The forward-2y odds are not monotonic in age: '+pct(D.odds.table[4].forward_2y)+' at 2 years, '+pct(D.odds.table[5].forward_2y)+' at 3 years — the 2024+ cohort dummy steps the odds up.'));
var co=D.odds_cohorts.filter(function(c){return c.fitted;});
if(co.length){oSec.appendChild(tbl([
 ['Listing cohort',0],['n',1,1],['Token rate',2,1],['Forward-2y at 30d',3,1],['at 1y',4,1],['at 2y',5,1]
],co.map(function(c){return [esc(c.label),c.n,pct(c.token_rate),pct(c.forward_30d),pct(c.forward_1y),pct(c.forward_2y)];}),true));
oSec.appendChild(el('div','note','Cohorts do not fully agree, so the table is shown and the pooled fit is used.'));}
wrap.appendChild(oSec);

/* evidence: supply */
var sup=D.supply;
var sSec=sec('Supply & unlocks — as far as the sealed snapshot can speak','median mcap/TVL '+sup.overall_median_ratio.toFixed(2)+' · p25–p75 '+sup.ratio_p25.toFixed(2)+'–'+sup.ratio_p75.toFixed(2));
sSec.appendChild(tbl([
 ['Cohort',0],['n',1,1],['Median mcap/TVL',2,1],['Median mcap',3,1],['Median TVL',4,1]
],sup.cohorts.map(function(c){return [esc(c.bucket),c.n,c.median_ratio.toFixed(2),$c(c.median_mcap_usd),$c(c.median_tvl_usd)];}),true));
var avail=sup.data_availability.filter(function(a){return !a.available;}).map(function(a){return a.field;});
sSec.appendChild(el('div','note','mcap/TVL multiples are computable from market cap and TVL — and the multiple does not grow with age (slope '+sup.slope_log_ratio_vs_log_age.toFixed(3)+', n='+sup.slope_n+'). No '+avail.map(esc).join(', no ')+' — recorded, not filled.'));
wrap.appendChild(sSec);

/* board */
var bSec=sec('The board — pre-token protocols','WF miss ×'+D.range_honesty.wf_med.toFixed(2)+' · Brier '+D.odds_test.loo.brier.toFixed(3)+' · range '+Math.round(D.range_honesty.wf_p50*100)+'%/'+Math.round(D.range_honesty.wf_p80*100)+'%');
var ctl=el('div','controls');var ctl2=el('div','controls');
var verdicts=[['all','All'],['farm','Farm'],['marginal','Marginal'],['skip','Skip']];
var vg=el('div','grp');
verdicts.forEach(function(v){var b=el('button',S.verdict===v[0]?'on':'',v[1]);b.dataset.v=v[0];
  b.onclick=function(){S.verdict=v[0];if(v[0]==='farm'){S.sort='net';S.dir=-1;}renderBoard();};vg.appendChild(b);});
ctl.appendChild(vg);
var tickets=[1000,3000,10000,25000];
var tg=el('div','grp');
tickets.forEach(function(t){var b=el('button',S.ticket===t?'on':'','$'+(t/1000)+'K');b.dataset.t=t;
  b.onclick=function(){S.ticket=t;reprice();renderBoard();renderFarmTop();if(S.sel)openDrawer(S.sel);};tg.appendChild(b);});
ctl.appendChild(el('label',null,'Ticket'));ctl.appendChild(tg);
var shares=[0.035,0.07,0.14];
var sg=el('div','grp');
shares.forEach(function(s){var b=el('button',S.share===s?'on':'',(s*100).toFixed(1)+'%');b.dataset.s=s;
  b.onclick=function(){S.share=s;reprice();renderBoard();renderFarmTop();if(S.sel)openDrawer(S.sel);};sg.appendChild(b);});
ctl.appendChild(el('label',null,'Drop share'));ctl.appendChild(sg);
var catSel=el('select',null,'<option value="">all categories</option>'+D.categories.map(function(c){return '<option>'+esc(c)+'</option>';}).join(''));
catSel.onchange=function(){S.cat=catSel.value;renderBoard();};
ctl2.appendChild(catSel);
var chainSet={};D.rows.forEach(function(r){r.chains.forEach(function(c){chainSet[c]=1;});});
var chainSel=el('select',null,'<option value="">all chains</option>'+Object.keys(chainSet).sort().map(function(c){return '<option>'+esc(c)+'</option>';}).join(''));
chainSel.onchange=function(){S.chain=chainSel.value;renderBoard();};
ctl2.appendChild(chainSel);
var qIn=el('input',null);qIn.placeholder='Search protocols';qIn.type='search';
qIn.oninput=function(){S.q=qIn.value;renderBoard();};
ctl2.appendChild(qIn);
var countEl=el('span','count');
ctl2.appendChild(countEl);
var csvBtn=el('button',null,'CSV');csvBtn.style.cssText='background:var(--panel);color:var(--mut);border:1px solid var(--line2);font:600 11px var(--sans);padding:5px 9px;cursor:pointer';
csvBtn.onclick=function(){download('radar-10-board.csv','text/csv',csv());};
ctl2.appendChild(csvBtn);
var jsonBtn=el('button',null,'JSON');jsonBtn.style.cssText=csvBtn.style.cssText;
jsonBtn.onclick=function(){download('radar-10-board.json','application/json',JSON.stringify(filtered().map(function(r){return rowJson(r);}),null,1));};
ctl2.appendChild(jsonBtn);
bSec.appendChild(ctl);bSec.appendChild(ctl2);
var boardWrap=el('div',null);
bSec.appendChild(boardWrap);
bSec.appendChild(el('div','note','Click a row for how the figure is made; click a column header to sort. Low end = launch value at one residual sigma × the lower 90% odds bound. Net/h is the re-priced farm at the ticket and drop share above (deposit capped at 0.1% of TVL; gas sunk; the deposit comes back). Farm = net beats a 4% T-bill AND pays ≥ $25/h; marginal = net > 0; skip = net ≤ 0.'));
wrap.appendChild(bSec);
function rowJson(r){var f=farmOf(r);return {rank:r.rank,name:r.name,slug:r.slug,category:r.category,tvl_usd:r.tvl_usd,change_7d:r.change_7d,age_days:r.age_days,value_if_launches_usd:r.model.comps_implied_usd,token_odds:r.model.odds_2y,implied_value_usd:r.implied_value_usd,low_end_usd:r.model.expected_low_usd,farm_verdict:f.verdict,net_usd:f.net_usd,net_per_hour_usd:f.net_per_hour_usd};}
/* CSV: neutralise a leading formula character so a spreadsheet does not run the name. */
function csvCell(v){var s=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function csv(){
  var rows=filtered();
  var lines=['rank,name,slug,category,tvl_usd,change_7d,age_days,value_if_launches_usd,token_odds,implied_value_usd,low_end_usd,farm_verdict,net_usd,net_per_hour_usd'];
  rows.forEach(function(r){var f=farmOf(r);
    lines.push([r.rank,csvCell(r.name),csvCell(r.slug),csvCell(r.category||''),r.tvl_usd,r.change_7d==null?'':r.change_7d,r.age_days==null?'':r.age_days,r.model.comps_implied_usd,r.model.odds_2y,r.implied_value_usd,r.model.expected_low_usd,f.verdict,f.net_usd,f.net_per_hour_usd].join(','));});
  return lines.join('\n');
}
function download(name,mime,text){
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:mime}));a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);
}
var boardCols=[
 ['#',function(r){return r.rank;},1],
 ['Range',function(r){return r.detail.rank_lo+'–'+r.detail.rank_hi;},1],
 ['Protocol',function(r){var f=farmOf(r);return '<b>'+esc(r.name)+'</b><br><span class="sub2">'+esc(r.category||'—')+' · '+chn(r)+'</span><br><span class="sub2">'+r.farm_steps.length+' steps · '+f.hold_days+'d · '+f.active_hours+'h · '+$e(f.deposit_usd)+' deposit</span>';}],
 ['TVL',function(r){return $c(r.tvl_usd);},1],
 ['7d',function(r){return chg(r.change_7d);},1],
 ['Age',function(r){return r.age_days==null?'—':r.age_days+'d';},1],
 ['If launches',function(r){return $c(r.model.comps_implied_usd);},1],
 ['Odds',function(r){return pct(r.model.odds_2y)+'<span class="obar"><i style="width:'+Math.round(r.model.odds_2y*100)+'%"></i></span>';},1],
 ['Implied',function(r){return '<b>'+$c(r.implied_value_usd)+'</b>';},1],
 ['Low end',function(r){return $c(r.model.expected_low_usd);},1],
 ['Net/h<br>before capital',function(r){return $d(farmOf(r).net_per_hour_usd);},1],
 ['Verdict',function(r){return verdictHtml(farmOf(r).verdict);}]
];
var pv=sec('The board — top by expected value'),pvT=null;
function renderPreview(){var t=tbl([0,2,6,7,8,10,11].map(function(i){return boardCols[i];}),D.rows.slice(0,6),false,function(r){return ' data-slug="'+esc(r.slug)+'"';});if(pvT)pv.replaceChild(t,pvT);else pv.appendChild(t);pvT=t;}
renderPreview();
var ckLine=el('div','note','checks: recomputing…');pv.appendChild(ckLine);
pv.onclick=function(e){var t=e.target.closest('tr');if(t&&t.dataset.slug)openDrawer(t.dataset.slug);};
wrap.insertBefore(pv,lSec);
function renderBoard(){
  var rows=filtered();
  var t=tbl(boardCols,rows,false,function(r){return ' data-slug="'+esc(r.slug)+'"'+(S.sel===r.slug?' class="sel"':'');});
  boardWrap.innerHTML='';boardWrap.appendChild(t);
  /* Column headers sort the board. */
  var sortKeys=['rank',null,'name','tvl',null,null,null,'odds','implied',null,'net',null];
  var ths=t.querySelectorAll('thead th');
  for(var hi=0;hi<ths.length;hi++){var k=sortKeys[hi];if(!k)continue;
    (function(th,key){
      th.className+=' sortable';th.title='sort by '+key;
      if(S.sort===key){th.className+=' sorted';th.textContent+=(S.dir===1?' ▲':' ▼');}
      th.onclick=function(){if(S.sort===key)S.dir=-S.dir;else{S.sort=key;S.dir=key==='name'?1:-1;}renderBoard();};
    })(ths[hi],k);}
  var fc={farm:0,marginal:0,skip:0};
  for(var i=0;i<D.rows.length;i++)fc[farmOf(D.rows[i]).verdict]++;
  countEl.innerHTML='<b>'+num(rows.length)+'</b> of '+num(D.coverage.board)+' rows'+(S.sort==='net'&&S.dir===-1?' · sorted by net/hour':'')+' · farm <b>'+fc.farm+'</b> · marginal <b>'+fc.marginal+'</b> · skip <b>'+fc.skip+'</b> at $'+(S.ticket/1000)+'K / '+(S.share*100).toFixed(1)+'% · net before capital charge';
  if(M&&worthV&&worthS){ /* KPI shows the live verdicts */
    worthV.textContent=fc.farm+' of '+D.coverage.board;
    worthS.textContent=fc.marginal+' marginal · '+fc.skip+' skip · $'+(S.ticket/1000)+'K / '+(S.share*100).toFixed(1)+'% · $25/h bar, T-bill 4%';
  }
  vg.querySelectorAll('button').forEach(function(b){b.className=S.verdict===b.dataset.v?'on':'';});
  tg.querySelectorAll('button').forEach(function(b){b.className=S.ticket===+b.dataset.t?'on':'';});
  sg.querySelectorAll('button').forEach(function(b){b.className=S.share===+b.dataset.s?'on':'';});
  renderPreview();
}
boardWrap.addEventListener('click',function(ev){
  var tr=ev.target.closest('tr[data-slug]');
  if(tr)openDrawer(tr.dataset.slug);
});

function renderFarmTop(){
  if(M){
    var sub=fSec.querySelector('.r');
    if(sub)sub.textContent='deposit capped at 0.1% of TVL · '+(S.share*100).toFixed(1)+'% pool · 12 weeks · 3.5 h · T-bill 4% · ticket $'+(S.ticket/1000)+'K';
    farmNote.textContent='The farm is pro-rata: the modelled drop is the farmer’s TVL share times '+(S.share*100).toFixed(1)+'% of the launch value, times the token odds. No token: the deposit comes back; the loss is the gas plus the T-bill.';
  }else{
    farmNote.textContent='The farm is pro-rata: the modelled drop is the farmer’s TVL share times 7% of the launch value, times the token odds. (Stored reference plan — model.js did not load.) No token: the deposit comes back; the loss is the gas plus the T-bill.';
  }
  var scored=D.rows.map(function(r){var f=farmOf(r);return {r:r,f:f};});
  scored.sort(function(a,b){return b.f.net_per_hour_usd-a.f.net_per_hour_usd;});
  var top=scored.slice(0,12);
  var nf=0;for(var i=0;i<scored.length;i++)if(scored[i].f.verdict==='farm')nf++;
  var fh=fSec.querySelector('h2');if(fh&&fh.firstChild)fh.firstChild.nodeValue='Highest net/hour — '+(nf?nf+' meet FARM':'none meets FARM');
  if(evF)evF.textContent=nf+' FARM · best $'+top[0].f.net_per_hour_usd.toFixed(2)+'/h '+top[0].f.verdict.toUpperCase();
  farmWrap.innerHTML='';
  farmWrap.appendChild(tbl([
   ['#',function(x){return x.r.rank;},1],
   ['Protocol',function(x){return '<b>'+esc(x.r.name)+'</b><br><span class="sub2">'+esc(x.r.category||'—')+' · '+chn(x.r)+'</span>';}],
   ['Deposit',function(x){return $e(x.f.deposit_usd);},1],
   ['Modelled drop',function(x){return $e(x.f.drop_modelled_usd);},1],
   ['Sunk cost',function(x){return $d(x.f.total_cost_usd);},1],
   ['Net',function(x){return $s(x.f.net_usd);},1],
   ['Net/h',function(x){return '<b>'+$d(x.f.net_per_hour_usd)+'</b>';},1],
   ['T-bill',function(x){return $e(x.f.tbill_usd);},1],
   ['Verdict',function(x){return verdictHtml(x.f.verdict);}]
  ],top,false,function(x){return ' data-slug="'+esc(x.r.slug)+'"';}));
}
farmWrap.addEventListener('click',function(ev){
  var tr=ev.target.closest('tr[data-slug]');
  if(tr)openDrawer(tr.dataset.slug);
});

/* live anchors */
var aSec=sec('Traded anchors — the 128 protocols whose market cap fits the curve','the value model is fitted on these, not on the board');
var liveDet=el('details',null);
liveDet.innerHTML='<summary style="cursor:pointer;color:var(--mut);font-size:11.5px;padding:6px 0">show '+num(D.live.length)+' traded protocols (TVL, market cap, mcap/TVL)</summary>';
var liveRows=D.live.slice().sort(function(a,b){return b.tvl_usd-a.tvl_usd;});
liveDet.appendChild(tbl([
 ['Protocol',function(r){return '<b>'+esc(r.name)+'</b><br><span class="sub2">'+esc(r.category||'—')+' · '+esc(r.chains.join(', '))+'</span>';}],
 ['TVL',function(r){return $c(r.tvl_usd);},1],
 ['Market cap',function(r){return $c(r.mcap_usd);},1],
 ['Mcap/TVL',function(r){return xm(r.mcap_usd/r.tvl_usd);},1],
 ['7d',function(r){return chg(r.change_7d);},1],
 ['Age',function(r){return r.age_days==null?'—':r.age_days+'d';},1]
],liveRows,true));
aSec.appendChild(liveDet);
if(D.screening){var sBy={};D.screening.anchors.forEach(function(a){sBy[a.slug]=a;});
var sDet=el('details',null);
sDet.innerHTML='<summary style="cursor:pointer;color:var(--mut);font-size:11.5px;padding:6px 0">show screening evidence — one DEX reference pair per anchor</summary>';
var sRows=liveRows.map(function(r){var a=sBy[r.slug]||{};return {n:'<b>'+esc(r.name)+'</b>',liq:a.liq==null?'—':$c(a.liq),vol:a.vol==null?'—':$c(a.vol),tx:a.tx24==null?'—':num(a.tx24),age:a.age==null?'—':a.age+'d',bst:a.boost?'yes':'no',flg:a.flags&&a.flags.length?esc(a.flags.join(', ')):'—',r7:a.r7==null?'—':chg(a.r7*100),r22:a.r22==null?'—':chg(a.r22*100)};});
sDet.appendChild(tbl([['Protocol','n'],['Liquidity','liq',1],['Vol 24h','vol',1],['Tx 24h','tx',1],['Pair age','age',1],['Boost','bst',1],['Flags','flg'],['7d','r7',1],['~22d partial','r22',1]],sRows,true));
aSec.appendChild(sDet);
var bt=D.screening.backtest;
aSec.appendChild(el('div','note','Backtest 7d / ~22d partial after 14 Nov (the 30d window was not yet observable): flagged median '+chg(bt.flagged.med7*100)+' / '+chg(bt.flagged.med22*100)+' (n='+bt.flagged.n7+'), unflagged '+chg(bt.unflagged.med7*100)+' / '+chg(bt.unflagged.med22*100)+' (n='+bt.unflagged.n7+') — the flags did not predict worse returns, so this table is transparency only, not a predictive claim. Holder/mint data not available free at build.'));}
wrap.appendChild(aSec);

/* detail drawer */
var drawer=null;
function openDrawer(slug){
  var r=null;for(var i=0;i<D.rows.length;i++)if(D.rows[i].slug===slug){r=D.rows[i];break;}
  if(!r)return;
  S.sel=slug;renderBoard();
  if(drawer)drawer.remove();
  var f=farmOf(r),m=r.model,det=r.detail;
  /* How the figure is made, from independent inputs. */
  var flatMult=(refit&&isFinite(refit.naive_ratio))?refit.naive_ratio:D.supply.overall_median_ratio;
  var curveVal=Math.max(1,Math.pow(10,D.fit.intercept+D.fit.slope*Math.log10(r.tvl_usd)));
  var catOff=D.fit.category_offsets[r.category||'(null)'];
  if(catOff==null)catOff=0;
  var catFactor=Math.pow(10,catOff);
  var sizeFactor=curveVal/(r.tvl_usd*flatMult);
  var p50lo=r.implied_value_usd/Math.pow(10,0.674*cvRmse),p50hi=r.implied_value_usd*Math.pow(10,0.674*cvRmse);
  var p80lo=r.implied_value_usd/Math.pow(10,1.282*cvRmse),p80hi=r.implied_value_usd*Math.pow(10,1.282*cvRmse);
  var band='';
  if(M){var feat=M.oddsFeatures(r,D.odds,asOfMs);var age=M.ageDays(r.listed_at,asOfMs);if(age==null)age=D.odds.undated_age_days;
    var b=M.oddsForward2yBand(D.odds.beta,D.odds.cov,feat,age);
    if(b)band=' (90% band '+pct(b.low)+'–'+pct(b.high)+')';}
  var stepsList=M?M.repriceSteps(r.farm_steps,r.farm_plan.deposit_usd,f.deposit_usd):r.farm_steps;
  var stepLi=function(s,i){return '<li><i>'+(i+1)+'</i>'+esc(s)+'</li>';};
  drawer=el('div','drawer');
  drawer.innerHTML='<button class="x">close ✕</button>'+
   '<h2>'+esc(r.name)+' <span class="sub2">#'+r.rank+' of '+num(D.coverage.board)+' · rank #'+det.rank_lo+'–#'+det.rank_hi+' across 200 bootstrap refits</span></h2>'+
   '<div class="sub">'+esc(r.category||'—')+' · '+esc(r.chains.join(', '))+' · TVL '+$e(r.tvl_usd)+' · 7d '+chg(r.change_7d)+' · '+(r.age_days==null?'listed date unknown':r.age_days+' days listed')+'</div>'+
   '<div class="d2"><div>'+
   '<h3>How the figure is made</h3>'+
   '<table class="plain"><tbody>'+
   '<tr><td>TVL</td><td class="num">'+$e(r.tvl_usd)+'</td></tr>'+
   '<tr><td>× flat multiple (median mcap/TVL, traded comps)</td><td class="num">×'+flatMult.toFixed(3)+'</td></tr>'+
   '<tr><td>× size curve (fitted, slope '+D.fit.slope.toFixed(3)+')</td><td class="num">×'+sizeFactor.toFixed(3)+'</td></tr>'+
   '<tr><td>× category '+(r.category?esc(r.category):'—')+' ('+(catOff>=0?'+':'')+catOff.toFixed(3)+' dex)</td><td class="num">×'+catFactor.toFixed(3)+'</td></tr>'+
   '<tr><td><b>Value if a token launches</b></td><td class="num"><b>'+$e(m.comps_implied_usd)+'</b></td></tr>'+
   '<tr><td>× token odds, forward 2y'+band+'</td><td class="num">×'+m.odds_2y.toFixed(2)+'</td></tr>'+
   '<tr><td><b>Implied value</b></td><td class="num"><b>'+$e(r.implied_value_usd)+'</b></td></tr>'+
   '<tr><td>Low end (one residual sigma × lower odds bound)</td><td class="num">'+$e(m.expected_low_usd)+'</td></tr>'+
   '</tbody></table>'+
   '<div class="note">The flat multiple prices every TVL dollar the same; the size curve corrects it — slope '+D.fit.slope.toFixed(3)+' is below 1, so the multiple shrinks as TVL grows. Growth, maturity, chain and momentum are 1.0 — the term tests dropped them.</div>'+
   '<h3>Nearest priced peers — held-out model</h3>'+
   '<div id="peers"></div>'+
   '<h3>Cap on TVL — traded, board, this one</h3>'+
   '<div id="scatter"></div>'+
   '</div><div>'+
   '<div class="big">'+$e(r.implied_value_usd)+' <small>expected value</small></div>'+
   '<div class="sub">low end <b>'+$e(m.expected_low_usd)+'</b> · P25–P75 '+$c(p50lo)+'–'+$c(p50hi)+' · P10–P90 '+$c(p80lo)+'–'+$c(p80hi)+'</div>'+
   '<h3>Farm verdict — '+f.verdict.toUpperCase()+'</h3>'+
   '<div id="farmbox"></div>'+
   '<h3>Net by deposit × drop share</h3>'+
   '<div id="netm"></div>'+
   '<h3>Farm plan — 11 steps, costed'+(M?'':' · stored $10K / 7% reference plan')+'</h3>'+
   '<ol class="steps">'+stepsList.slice(0,3).map(stepLi).join('')+'</ol>'+
   '</div></div>'+
   '<h3>What moves the value</h3>'+
   '<div id="sens"></div>'+
   '<h3>Farm plan — continued</h3>'+
   '<ol class="steps" start="4">'+stepsList.slice(3).map(function(s,i){return stepLi(s,i+3);}).join('')+'</ol>';
  drawer.querySelector('.x').onclick=function(){drawer.remove();drawer=null;S.sel=null;renderBoard();};
  var peersEl=drawer.querySelector('#peers');
  peersEl.appendChild(tbl([
   ['Peer',function(p){return '<b>'+esc(p.name)+'</b>';}],
   ['TVL',function(p){return $c(p.tvl_usd);},1],
   ['Market cap',function(p){return $c(p.mcap_usd);},1],
   ['Cap/TVL',function(p){return xm(p.cap_tvl);},1],
   ['Model ratio',function(p){return xm(p.model_ratio);},1]
  ],det.peers,true));
  peersEl.appendChild(el('div','note','Model ratio = actual market cap ÷ the model’s leave-one-out prediction. Same category first, then closest by TVL.'));
  var sensEl=drawer.querySelector('#sens');
  sensEl.appendChild(tbl([
   ['Scenario',0],['Launch value',1,1],['Odds',2,1],['Implied',3,1]
  ],det.sensitivity.map(function(s){return [esc(s.scenario),$c(s.launch_usd),pct(s.odds_2y),$c(s.implied_usd)];}),true));
  var netEl=drawer.querySelector('#netm');
  var tickets=[1000,3000,10000,25000],shares=[0.035,0.07,0.14];
  var netRows;
  if(M){ /* re-priced live with model.js */
    netRows=tickets.map(function(t){
      var dep=null,cells=[];
      shares.forEach(function(s){
        var p=M.farmPlan(r,m.comps_implied_usd,m.odds_2y,m.odds_2y_low,cvRmse,t,s);
        if(dep==null)dep=p.deposit_usd;
        cells.push($s(p.net_usd));
      });
      return [$e(dep)].concat(cells);
    });
  }else{
    netRows=det.net_matrix.map(function(n){return [$e(n.deposit_usd),$s(n.share_035),$s(n.share_07),$s(n.share_14)];});
  }
  netEl.appendChild(tbl([
   ['Deposit (capped)',0],['Drop 3.5%',1,1],['Drop 7%',2,1],['Drop 14%',3,1]
  ],netRows,true));
  netEl.appendChild(el('div','note','Net = modelled drop minus the sunk cost, at each deposit and drop share'+(M?', re-priced live with model.js':' (stored reference plan)')+'. The deposit is still capped at 0.1% of TVL.'));
  var fb=drawer.querySelector('#farmbox');
  var downside=f.total_cost_usd+f.tbill_usd;
  fb.appendChild(el('div','kv',
   '<div><div class="l">Deposit (capped 0.1% TVL)</div><div class="v">'+$e(f.deposit_usd)+'</div></div>'+
   '<div><div class="l">Modelled drop</div><div class="v">'+$e(f.drop_modelled_usd)+' <small>if a token launches: '+$e(f.drop_cond_usd)+'</small></div></div>'+
   '<div><div class="l">Sunk cost (gas)</div><div class="v">'+$d(f.total_cost_usd)+' <small>setup '+$d(f.setup_gas_usd)+' + weekly '+$d(f.weekly_gas_usd)+'×'+f.weeks+' + claim '+$d(f.claim_gas_usd)+' + revoke '+$d(f.revoke_gas_usd)+'</small></div></div>'+
   '<div><div class="l">Work</div><div class="v">'+f.active_hours+' h <small>over '+f.hold_days+' days</small></div></div>'+
   '<div><div class="l">Net</div><div class="v">'+$s(f.net_usd)+' <small>'+$d(f.net_per_hour_usd)+'/h</small></div></div>'+
   '<div><div class="l">Capital charge — T-bill 4% on the deposit</div><div class="v">'+$e(f.tbill_usd)+'</div></div>'+
   '<div><div class="l">Net after capital charge</div><div class="v">'+$s(f.net_usd-f.tbill_usd)+' <small>'+$d((f.net_usd-f.tbill_usd)/f.active_hours)+'/h</small></div></div>'));
  var beTxt=f.breakeven_share_pct==null?(f.band_low_usd===0?'no break-even — the low end is $0':'no break-even at the low end — even a 100% pool share would not cover the gas'):f.breakeven_share_pct.toFixed(2)+'%';
  fb.appendChild(el('div','note','If no token arrives in 24 months the deposit comes back — the loss is the gas plus the capital charge (T-bill 4%): <b>'+$s(downside)+'</b>. Break-even drop share (low end): '+beTxt+'. Farm needs net &gt; charge AND ≥ $25/h; marginal net &gt; 0; otherwise skip.'));
  drawer.querySelector('#scatter').appendChild(scatterSvg(r));
  document.body.appendChild(drawer);
}
function scatterSvg(row){
  var pts=[];
  for(var i=0;i<D.live.length;i++){var l=D.live[i];pts.push({x:Math.log10(l.tvl_usd),y:Math.log10(l.mcap_usd),c:'#e8a33d',r:1.6});}
  for(var j=0;j<D.rows.length;j++){var b=D.rows[j];pts.push({x:Math.log10(b.tvl_usd),y:Math.log10(b.implied_value_usd),c:'#9a7ee8',r:1.6});}
  var rx=Math.log10(row.tvl_usd),ry=Math.log10(row.implied_value_usd);
  var xs=pts.map(function(p){return p.x;}),ys=pts.map(function(p){return p.y;});
  var x0=Math.min.apply(null,xs)-0.1,x1=Math.max.apply(null,xs)+0.1,y0=Math.min.apply(null,ys)-0.1,y1=Math.max.apply(null,ys)+0.1;
  var W=640,H=250,pl=44,pb=22,pt=8,pr=8;
  var X=function(x){return pl+(x-x0)/(x1-x0)*(W-pl-pr);};
  var Y=function(y){return pt+(1-(y-y0)/(y1-y0))*(H-pt-pb);};
  var s='<svg class="scatter" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="log TVL against log value">';
  s+='<line x1="'+pl+'" y1="'+(H-pb)+'" x2="'+(W-pr)+'" y2="'+(H-pb)+'" stroke="#2a3a4f"/><line x1="'+pl+'" y1="'+pt+'" x2="'+pl+'" y2="'+(H-pb)+'" stroke="#2a3a4f"/>';
  for(var gx=Math.ceil(x0);gx<=x1;gx++){s+='<text x="'+X(gx)+'" y="'+(H-6)+'" fill="#5c6a7c" font-size="9" text-anchor="middle">$'+Math.pow(10,gx).toExponential(0)+'</text>';}
  for(var gy=Math.ceil(y0);gy<=y1;gy++){s+='<text x="'+(pl-4)+'" y="'+(Y(gy)+3)+'" fill="#5c6a7c" font-size="9" text-anchor="end">$'+Math.pow(10,gy).toExponential(0)+'</text>';}
  for(var k=0;k<pts.length;k++){s+='<circle cx="'+X(pts[k].x).toFixed(1)+'" cy="'+Y(pts[k].y).toFixed(1)+'" r="'+pts[k].r+'" fill="'+pts[k].c+'" opacity="0.75"/>';}
  s+='<circle cx="'+X(rx).toFixed(1)+'" cy="'+Y(ry).toFixed(1)+'" r="4.5" fill="#e06c5a" stroke="#0a0e14" stroke-width="1.5"/>';
  s+='<text x="'+(W-pr)+'" y="'+(pt+10)+'" fill="#8a97a8" font-size="10" text-anchor="end">amber = traded mcap · violet = board implied · red = this protocol</text>';
  s+='<text x="'+pl+'" y="'+(H-6)+'" fill="#5c6a7c" font-size="9">TVL (log) →</text></svg>';
  var d=document.createElement('div');d.innerHTML=s;return d.firstChild;
}

/* footer */
var ft=el('footer',null);
ft.innerHTML='<h2>Method, in one paragraph</h2>'+
 'Log10(market cap) is fitted on '+D.fit.n_clean+' traded comps (two-pass OLS, trim 1.5 dex, n='+D.fit.n_fit+'), plus shrunk category offsets (k=25). A launch value is that curve at the protocol’s TVL; the expected value multiplies it by the forward-2y token odds from a logistic on ln(1+years listed), ln(TVL/$100M), 7-day growth, the 2024+ cohort dummy and the category token share (n='+D.odds.n+', pseudo=50), ridge (λ=20). The farm is pro-rata: deposit min($10,000, 0.1% of TVL), pool 7% of the launch value, 12 weeks, 3.5 h, gas sunk, judged against a 4% T-bill. Terms were kept or dropped on two blind splits (ladders above).'+
 '<h2>What was not reached — stated, not claimed</h2>'+
 '<span class="miss">Walk-forward typical miss ×'+D.range_honesty.wf_med+' against a target of &lt; ×2.26</span> (best top-3); <span class="miss">token-odds Brier '+D.odds_test.loo.brier.toFixed(3)+' LOO / '+D.odds_test.walk_forward.brier.toFixed(3)+' walk-forward against &lt; 0.193</span> (best top-3). A cure model for never-tokenising protocols failed both halves, so no ever-odds is claimed. Odds here mean a token within 2 years; ever-odds would be roughly twice as high (Steakhouse 0.265 ever vs 0.137 forward-2y). The implied-value level is not the decider: the top three price Steakhouse at $68.7M, $24.1M and $15.1M and tie — what matters is the whole package.'+
 '<h2>What the snapshot cannot say</h2>'+
 'No FDV, no circulating-supply count, no locked/unlocked amounts, no unlock schedule, no allocation breakdown, no emission schedule — market cap and TVL only.'+
 '<h2>Dossier</h2>'+
 'This page is the entry: its source (app.css, app.js, index.html, model.js) is the dossier text; its screenshots are the board, the detail view, the filtered view and the odds evidence. Gate checks: '+D.gate_checks.filter(function(g){return g.ok;}).length+'/'+D.gate_checks.length+' pass.';
wrap.appendChild(ft);
var q=new URLSearchParams(location.search).get('detail');
if(q)openDrawer(q);
if(drawer){drawer.style.cssText='position:static;width:auto;max-width:1240px;border:0;box-shadow:none';drawer.querySelector('.x').remove();var bk=el('div','note','<a href="index.html">← back to board</a>');drawer.insertBefore(bk,drawer.firstChild);app.innerHTML='';}
else{app.innerHTML='';app.appendChild(wrap);}

/* live recompute */
function runChecks(){
  M=window.RADAR_MODEL;
  if(!M){checksEl.innerHTML='<span class="bad">✗ model.js did not load — the live recompute cannot run</span>';
    var fr=fSec.querySelector('.r');if(fr)fr.textContent='stored reference plan · model.js did not load, live re-pricing unavailable';
    if(ckLine)ckLine.textContent='checks: model.js did not load';
    return;}
  var parts=[];
  refit=M.refitCurve(D.live);
  /* Refit must match to 3 decimals. */
  var refitOk=refit.intercept.toFixed(3)===D.fit.intercept.toFixed(3)&&refit.slope.toFixed(3)===D.fit.slope.toFixed(3)&&refit.n_fit===D.fit.n_fit&&refit.n_clean===D.fit.n_clean;
  parts.push('<span>refit in this browser: intercept <b>'+refit.intercept.toFixed(3)+'</b> slope <b>'+refit.slope.toFixed(3)+'</b> n='+refit.n_fit+'/'+refit.n_clean+' — '+(refitOk?'<span class="ok">matches main.ts</span>':'<span class="bad">DIFFERS from main.ts</span>')+'</span>');
  var model={intercept:D.fit.intercept,slope:D.fit.slope,offsets:D.fit.category_offsets};
  var ok=0,okLaunch=0,okOdds=0,okLow=0,okFarm=0,tot=0;
  var livePairs=[];
  for(var i=0;i<D.rows.length;i++){var r=D.rows[i];
    var imp=M.impliedOf(r,model,asOfMs,D.model);
    var feat=M.oddsFeatures(r,D.odds,asOfMs);
    var age=M.ageDays(r.listed_at,asOfMs);if(age==null)age=D.odds.undated_age_days;
    var odds=M.oddsForward2y(D.odds.beta,feat,age);
    var oddsLow=M.oddsForward2yLow(D.odds.beta,D.odds.cov,feat,age);
    var ev=Math.round(imp.implied_usd*odds);
    var low=Math.round((imp.implied_usd/Math.pow(10,cvRmse))*oddsLow);
    var fp=M.farmPlan(r,imp.implied_usd,odds,oddsLow,cvRmse);
    tot+=ev;livePairs.push(r.slug+':'+ev+';');
    /* Each component is checked on its own. */
    var launchOk=imp.implied_usd===r.model.comps_implied_usd&&imp.comps_base_usd===r.model.comps_base_usd;
    var oddsOk=Math.abs(odds-r.model.odds_2y)<1e-9&&Math.abs(oddsLow-r.model.odds_2y_low)<1e-9;
    var evOk=ev===r.implied_value_usd;
    var lowOk=low===r.model.expected_low_usd;
    var farmOk=fp.net_usd===r.farm_plan.net_usd&&fp.net_per_hour_usd===r.farm_plan.net_per_hour_usd&&fp.verdict===r.farm_plan.verdict&&fp.deposit_usd===r.farm_plan.deposit_usd&&fp.total_cost_usd===r.farm_plan.total_cost_usd;
    if(launchOk)okLaunch++;if(oddsOk)okOdds++;if(lowOk)okLow++;if(farmOk)okFarm++;
    if(launchOk&&oddsOk&&evOk&&lowOk&&farmOk)ok++;
  }
  parts.push('<span>this table = board.json: <b>'+ok+' of '+D.rows.length+'</b> rows recomputed here (launch '+okLaunch+' · odds '+okOdds+' · low end '+okLow+' · farm '+okFarm+') '+(ok===D.rows.length?'<span class="ok">✓</span>':'<span class="bad">✗</span>')+'</span>');
  parts.push('<span>ranks in order, values never rise: <b>'+(D.rows.every(function(r,i){return r.rank===i+1&&(i===0||D.rows[i-1].implied_value_usd>=r.implied_value_usd);})?'<span class="ok">✓</span>':'<span class="bad">✗</span>')+'</b></span>');
  parts.push('<span>totals equal: <b>'+$e(tot)+'</b> '+(tot===D.checks.totals_equal_usd?'<span class="ok">✓</span>':'<span class="bad">✗</span>')+'</span>');
  /* Checksum from recomputed values. */
  var hex=M.fnv1a(livePairs.join('')).toString(16).padStart(8,'0');
  parts.push('<span>checksum <b>'+hex+'</b> '+(hex===D.checks.checksum_hex?'<span class="ok">= main.ts ✓</span>':'<span class="bad">≠ main.ts ✗</span>')+'</span>');
  if(ckLine)ckLine.textContent='checks: refit '+(refitOk?'✓':'✗')+' · '+ok+'/198 rows · checksum '+(hex===D.checks.checksum_hex?'✓':'✗');
  parts.push('<span>watchlist <b>'+D.checks.watchlist_ranked+' of '+D.checks.watchlist_total+'</b> ranked</span>');
  parts.push('<span>ledger <b>'+D.checks.ledger_total+' of '+D.checks.snapshot_total+'</b></span>');
  checksEl.innerHTML=parts.join('');
}
function init(){
  /* Model first: reprice() needs M. */
  try{runChecks();reprice();renderBoard();renderFarmTop();}
  catch(e){checksEl.innerHTML='<span class="bad">✗ '+esc(e.message)+'</span>';}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
