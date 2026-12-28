const $=s=>document.querySelector(s)
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names={review:'Review',notes:'Notes',tools:'Tools',ai:'Data & AI',portal:'Portal'}
const tag=s=>'<span class="tag '+s+'">'+names[s]+'</span>'
const link=p=>'<a href="https://'+p.site+'.bussei.jp'+esc(p.path)+'">'+esc(p.title)+'</a>'
const local=location.hostname==='127.0.0.1'
const admin=local&&location.pathname==='/admin/'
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
function ranking(r){
  const sections=en?[['articles','Most read','By views'],['tools','Tools and data','By views'],['rising','Trending','By gain in views'],['fields','Popular fields','By total views']]:[['articles','よく読まれた記事','閲覧数順'],['tools','人気のツール・データ','閲覧数順'],['rising','急上昇','前期間からの閲覧増加数順'],['fields','注目の分野','分野別の総閲覧数順']]
  const more=en?'Show all ＋':'すべて見る ＋'
  $('#content').innerHTML='<div class="grid">'+sections.map(([key,title,unit])=>
    '<section><h2>'+title+'<small>'+unit+'</small></h2><ol>'+
    (r[key].map((p,i)=>'<li '+(i>=5?'hidden':'')+'><strong>'+String(i+1).padStart(2,'0')+'</strong><div>'+
    (p.title?link(p):esc(p.field))+'<div class="sub">'+tag(p.site)+(p.title?esc(p.field):'')+'</div></div></li>').join('')||'<li>'+(key==='articles'?
      (en?'No article reached 10 views in this period.':'この期間に10回以上閲覧された記事はまだありません。'):
      (en?'No qualifying results.':'集計条件を満たす項目はありません。'))+'</li>')+
    '</ol>'+(r[key].length>5?'<button class="more">'+more+'</button>':'')+'</section>').join('')+'</div>'+
    (en?'<p>Up to 15 items with at least 10 views. Japanese and English views are combined. Titles and fields follow the Japanese catalog. Trending compares the previous period of equal length.</p>':'<p>期間中に10回以上閲覧された項目を最大15件掲載します。日本語版と英語版は合算し、記事は主分野で集計します。急上昇は直前の同じ日数と比較しています。</p>')
  document.querySelectorAll('.more').forEach(b=>b.onclick=()=>{
    b.parentElement.querySelectorAll('li:nth-child(n+6)').forEach(l=>l.hidden=!l.hidden)
    b.textContent=b.textContent.includes('＋')?(en?'Collapse −':'閉じる −'):more
  })
}
function inventory(data){
  $('#period').hidden=true
  $('#eyebrow').textContent=en?'Articles, tools and data':'記事・ツールの掲載状況'
  const count=data.inventory.reduce((sum,p)=>sum+p.count,0)
  $('#date').textContent=en?count+' pages across four sites':'4サイト 合計 '+count+' 件'
  $('.local-nav a[href="#content"]').textContent=en?'By field':'分野別の掲載数'
  $('#alert').textContent=en?'Popularity rankings are in preparation. Figures below are catalog counts.':'人気ランキングは集計準備中です。以下は公開目次に基づく掲載件数です。'
  $('.source').innerHTML=(en?'Source · Bussei.jp catalogs':'出典　Bussei.jp 各サイトの目次')+'<span id="updated"></span>'
  const units=en?['articles','articles','tools','pages']:['記事','記事','ツール','ページ']
  $('#content').innerHTML='<div class="grid">'+data.inventory.map(({site,count,fields},i)=>
    '<section><h2><a href="https://'+site+'.bussei.jp/'+(en?'en/':'')+'">'+names[site]+' ↗</a><small>'+count+' '+units[i]+'</small></h2>'+
    fields.map(([label,n])=>'<div class="bar"><span>'+esc(label)+'</span><div><i style="width:'+100*n/count+'%"></i></div><b>'+n+'</b></div>').join('')+'</section>'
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
    draw(r,{$,esc,tag,names,link})
  }
  $('#period').onclick=e=>{if(e.target.dataset.n)show(e.target.dataset.n)}
  show(30)
}
init().catch(err=>{
  console.error(err)
  $('#period').hidden=true
  $('#content').innerHTML=en?'<section>Rankings are currently unavailable.</section>':'<section><h2>統計を取得できませんでした</h2><p>'+(local?'接続設定・プロパティ番号・閲覧権限と起動端末のログをご確認ください。':'現在、集計データを準備しています。')+'</p></section>'
})
