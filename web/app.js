const $=s=>document.querySelector(s)
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names={review:'Review',notes:'Notes',tools:'Tools',ai:'Data & AI',portal:'Portal'}
const tag=s=>'<span class="tag '+s+'">'+names[s]+'</span>'
function link(p){
  const edition=en && p.english?.available
  const title=en ? p.english?.title || p.title : p.title
  return '<a href="https://'+p.site+'.bussei.jp'+(edition?'/en':'')+esc(p.path)+'">'+esc(title)+'</a>'+
    (en&&!edition?' <small class="jp" title="Available only in Japanese">JP</small>':'')
}
const local=location.hostname==='127.0.0.1'
const admin=local&&location.pathname==='/admin/details/'
const en=document.documentElement.lang==='en'
function setTheme(dark){
  document.documentElement.classList.toggle('dark',dark)
  $('#theme').setAttribute('aria-checked',String(dark))
}
try{setTheme(localStorage.getItem('theme')==='dark')}catch{}
$('#theme').onclick=()=>{
  const dark=!document.documentElement.classList.contains('dark')
  setTheme(dark)
  try{localStorage.setItem('theme',dark?'dark':'light')}catch{}
}
$('#locale').onclick=e=>{e.currentTarget.hash=location.hash}
const t=(ja,english)=>en?english:ja
const number=value=>value.toLocaleString(en?'en-US':'ja-JP',{maximumFractionDigits:1})
const pv=value=>number(value)+' <span>PV</span>'
const dayDate=(start,i)=>new Date(Date.parse(start)+86400000*i).toLocaleDateString(en?'en-GB':'ja-JP',
  {timeZone:'UTC',month:en?'short':'numeric',day:'numeric'})
const dayLabel=(start,daily,i)=>dayDate(start,i)+'　'+(daily[i]===null?t('記録なし','No data'):number(daily[i])+' PV')
function overview({summary,startDate}){
  const {daily,visitors}=summary
  const hasVisitors=Number.isSafeInteger(visitors)&&visitors>=0
  const count=daily.filter(v=>v!==null).length
  if(!count)return '<section>'+t('この期間の閲覧記録はありません。','No views recorded for this period.')+'</section>'
  const total=daily.reduce((sum,v)=>sum+(v??0),0)
  const date=i=>dayDate(startDate,i)
  const first=daily.findIndex(v=>v!==null),last=daily.findLastIndex(v=>v!==null)
  const peak=Math.max(...daily),peakIndex=daily.indexOf(peak)
  const label=i=>dayLabel(startDate,daily,i)
  const bars=daily.slice(first,last+1).map((v,i)=>
    '<i aria-hidden="true" style="--height:'+(v===null?0:100*v/(peak||1))+'%"></i>').join('')
  return `<section class="overview" aria-label="${t('閲覧状況','Traffic overview')}">
    <div class="stat"><h2>${t('総閲覧数','Page views')}</h2><b>${pv(total)}</b>
      <small>${t('全サイトの合計','All sites combined')}</small></div>
    <div class="stat visitors"><h2>${t('訪問者数','Visitors')}</h2><b>${hasVisitors?number(visitors)+t(' <span>人</span>',''):'—'}</b>
      <small>${hasVisitors?t('<span>期間内の</span>重複を除く','Unique users'):t('データなし','No data')}</small></div>
    <div class="stat"><h2>${t('1日平均','Daily average')}</h2><b>${pv(total/count)}</b>
      <small>${t('記録'+count+'日<span> / '+daily.length+'日</span>',count+' of '+daily.length+' days')}</small></div>
    <div class="trend">
      <h2>${t('日別閲覧数','Daily views')}<output>${label(peakIndex)}</output></h2>
      <div class="days" role="slider" aria-label="${t('日別閲覧数','Daily views')}" tabindex="0"
        aria-valuemin="${first+1}" aria-valuemax="${last+1}" aria-valuenow="${peakIndex+1}" aria-valuetext="${label(peakIndex)}">${bars}</div>
      <div class="axis"><span>${date(first)}</span><span>${last===first?'':date(last)}</span></div>
    </div></section>`
}
function bindTrend({daily},startDate){
  const chart=$('.days')
  if(!chart)return
  const first=Number(chart.ariaValueMin)-1
  const last=Number(chart.ariaValueMax)-1
  let index=Number(chart.ariaValueNow)-1
  function select(i){
    chart.children[index-first].classList.remove('selected')
    index=Math.min(last,Math.max(first,i))
    chart.children[index-first].classList.add('selected')
    const text=dayLabel(startDate,daily,index)
    $('.trend output').textContent=text
    chart.ariaValueNow=String(index+1)
    chart.ariaValueText=text
  }
  select(index)
  chart.onpointerdown=chart.onpointermove=e=>{
    const box=chart.getBoundingClientRect()
    select(first+Math.floor((e.clientX-box.left)/box.width*(last-first+1)))
  }
  chart.onkeydown=e=>{
    const keys={ArrowLeft:index-1,ArrowRight:index+1,ArrowDown:index-1,ArrowUp:index+1,Home:first,End:last}
    if(Object.hasOwn(keys,e.key)){e.preventDefault();select(keys[e.key])}
  }
}
function ranking(r,{longerArticles}){
  const s=r.summary
  const sections=[
    ['articles',t('よく読まれた記事','Most-read articles')],
    ['tools',t('人気のツール・データ','Popular tools and data')],
    ['fields',t('注目の分野','Popular fields')],
    ['rising',t('急上昇','Trending')]
  ]
  function section([key,title]){
    const list=r[key],rising=key==='rising'
    const total=s?.[key]??(s&&!rising?s.articles+s.tools:0)
    const caption=rising?t('前期間からの増加数','Increase from previous period'):
      s?t('合計 ','Total ')+pv(total):t('閲覧数順','By views')
    const metric=rising?'gain':'pv'
    let rank=0
    const rows=list.map((p,i)=>{
      const value=p[metric]
      if(!s||!i||value!==list[i-1][metric])rank=i+1
      const share=total?100*p.pv/total:0
      const field=en ? p.english?.field || p.field : p.field
      const sameLabel=en && field===names[p.site]
      const subtitle=!p.title && sameLabel ? '' : tag(p.site)+(p.title && !sameLabel ? esc(field) : '')
      const detail=rising?t('今期 ','Now ')+number(p.pv)+' PV':
        (share<0.1?'&lt;0.1':share.toFixed(1))+'%'
      return `<li${i>=5?' hidden':''}>
        <strong>${String(rank).padStart(2,'0')}</strong>
        <div class="item">${p.title?link(p):esc(field)}
          ${subtitle?'<div class="sub">'+subtitle+'</div>':''}
        </div>
        ${s?`<div class="amount"><b>${rising?'+':''}${pv(value)}</b><small>${detail}</small></div>
          <div class="meter" aria-hidden="true"><i style="width:${100*value/list[0][metric]}%"></i></div>`:''}
      </li>`
    }).join('')
    const empty=rising&&s&&!s.comparable?
      t('直前の同じ日数と比較するための記録が不足しています。','Not enough data to compare two complete periods.'):
      t('掲載条件を満たす項目はありません。','No qualifying results.')
    let next=''
    if(key==='articles'&&!rows){
      next=longerArticles
        ? '<button type="button" class="more" id="longer-period">'+t('90日間で見る','View 90 days')+'</button>'
        : '<a href="https://bussei.jp/'+(en?'en/':'')+'#latest">'+t('新着記事を見る','Browse recent articles')+' →</a>'
    }
    return `<section class="ranking ${key}"><h2>${title}<small>${caption}</small></h2>
      ${rows?'<ol>'+rows+'</ol>':'<p>'+empty+'</p>'+next}
      ${list.length>5?'<button class="more" aria-expanded="false">'+more+'</button>':''}</section>`
  }
  const more=t('すべて見る ＋','Show all ＋')
  const note=s?t('PVはトップページを含む延べ閲覧回数です。訪問者数は、選択期間中に集計対象のサイトを利用したGA4の総ユーザー数です。1日平均は記録のある日だけで算出します。割合は記事（Review・Notes）、ツール・データ（Tools・Data & AI）それぞれの総PVに占める比率です。分野は両者の合計を基準とします。棒の長さは各欄の1位を基準にしています。',
    'Page views (PV) include repeat visits and views of home pages. Google Analytics 4 counts each visitor once across the sites in this report during the selected period. The daily average excludes days with no data. Each percentage shows the share of views for articles, tools and data, or both combined for fields. The longest bar marks the top entry in each list.'):''
  const rules=s?t('記事は3 PV以上、その他は10 PV以上を対象に各15件まで掲載します。日英版は合算し、急上昇は直前の同じ日数と比較します。',
    'Each list shows up to 15 entries with at least 3 views for articles or 10 views for other entries. Counts include both language editions. Trending shows the increase in views over the previous period of the same length. JP indicates a page available only in Japanese.'):
    t('日本語版と英語版を合算した順位です。閲覧数は次回の集計後に表示されます。','Rankings combine Japanese and English views. Counts will appear after the next update.')
  $('#content').innerHTML=(s?overview(r):'')+'<div class="grid">'+sections.map(section).join('')+'</div><p>'+note+' '+rules+'</p>'
  if(s)bindTrend(s,r.startDate)
  const longer=$('#longer-period')
  if(longer)longer.onclick=()=>{
    const period=$('#period button[data-n="90"]')
    period.click()
    period.focus()
  }
  document.querySelectorAll('.more[aria-expanded]').forEach(b=>b.onclick=()=>{
    const expanded=b.getAttribute('aria-expanded')==='true'
    b.parentElement.querySelectorAll('li:nth-child(n+6)').forEach(l=>l.hidden=expanded)
    b.setAttribute('aria-expanded',String(!expanded))
    b.textContent=expanded?more:t('閉じる −','Collapse −')
  })
}
function inventory(data){
  $('#period').hidden=true
  $('#eyebrow').textContent=en?'Articles, tools and data':'記事・ツールの掲載状況'
  const count=data.inventory.reduce((sum,p)=>sum+p.count,0)
  $('#date').textContent=en?count+' pages in total':'合計 '+count+' 件'
  $('.local-nav a[href="#content"]').textContent=en?'By field':'分野別の掲載数'
  $('#alert').textContent=en?'Rankings are not yet available. The figures below show the number of pages in each category.':'人気ランキングは集計準備中です。以下は公開目次に基づく掲載件数です。'
  $('.source').innerHTML=(en?'Source · Bussei.jp catalogs':'出典　Bussei.jp 各サイトの目次')+'<span id="updated"></span>'
  const units=en?['articles','articles','tools','pages']:['記事','記事','ツール','ページ']
  $('#content').innerHTML='<div class="grid">'+data.inventory.map(({site,count,fields},i)=>
    '<section><h2><a href="https://'+site+'.bussei.jp/'+(en?'en/':'')+'">'+names[site]+' ↗</a><small>'+count+' '+units[i]+'</small></h2>'+
    fields.map(([label,n,english])=>'<div class="bar"><span>'+esc(en ? english || label : label)+'</span><div><i style="width:'+100*n/count+'%"></i></div><b>'+n+'</b></div>').join('')+'</section>'
  ).join('')+'</div>'
}
async function init(){
  if(admin){
    $('.bussei-language').hidden=true
    document.body.classList.remove('series-entrance')
    $('.local-nav').hidden=true
    $('main').classList.remove('VPHome')
    $('.top').style.marginTop='24px'
    $('#eyebrow').textContent='BUSSEI.JP　/　ANALYTICS'
    $('h1').textContent='アクセス解析'
  }
  const res=await fetch(admin?'/admin/data.json':'/ranking.json')
  if(!res.ok){
    const {reason}=await res.json().catch(()=>({}))
    const help={
      property_access:'Google 認証には成功しました。GA4 の対象プロパティでサービスアカウントの閲覧者権限を確認してください。',
      api_disabled:'Google Cloud で Google Analytics Data API を有効にしてください。',
      invalid:'プロパティ ID と認証情報の設定が不完全です。.env の設定後に再起動してください。',
      missing:'GA4 未接続です。.env にプロパティ ID と認証情報の保存先を設定してください。',
      scope:'Google のアクセス許可に Analytics の読み取り権限がありません。'
    }
    if(local && help[reason]){
      $('#period').hidden=true
      $('#content').innerHTML='<section><h2>GA4 の接続を確認してください</h2><p>'+help[reason]+'</p><button id="retry">再確認</button></section>'
      $('#retry').onclick=()=>location.reload()
      return
    }
    throw Error('Report unavailable')
  }
  const data=await res.json()
  if(!admin && data.inventory){
    inventory(data)
    $('#updated').textContent=(en?'Updated　':'更新　')+new Date(data.updated).toLocaleString(en?'en-GB':'ja-JP')
    return
  }
  if(data.demo)$('#alert').innerHTML=en?'<b>Demo</b>　All counts and rankings are simulated.':'<b>デモ表示</b>　数値と順位は動作確認用の架空データです。'
  if(local)$('#alert').innerHTML+='<a href="'+(admin?'/':'/admin/')+'">'+(admin?'公開画面の確認':en?'Admin (JP)':'管理画面')+' →</a>'
  for(const warning of data.warnings||[])$('#alert').innerHTML+='<div>'+esc(warning)+'</div>'
  const draw=admin?(await import('/admin.js')).dashboard:ranking
  $('#updated').textContent=(en?'Updated　':'更新　')+new Date(data.updated).toLocaleString(en?'en-GB':'ja-JP')
  function show(n){
    const r=data.periods[n]
    document.querySelectorAll('#period button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.n==n))
    $('#date').textContent=r.startDate+'　—　'+r.endDate
    const longerArticles=n!=90&&data.periods[90]?.articles?.length>0
    draw(r,{$,esc,tag,names,link,longerArticles})
  }
  $('#period').onclick=e=>{if(e.target.dataset.n)show(e.target.dataset.n)}
  show(30)
}
init().catch(err=>{
  console.error(err)
  $('#period').hidden=true
  $('#content').innerHTML=en?'<section>Rankings are currently unavailable.</section>':'<section><h2>統計を取得できませんでした</h2><p>'+(local?'接続設定・プロパティ番号・閲覧権限と起動端末のログをご確認ください。':'現在、集計データを準備しています。')+'</p></section>'
})
