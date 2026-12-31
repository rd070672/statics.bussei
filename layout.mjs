// Run after the Jobs build to refresh the shared navigation, then keep both index files.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const read=path=>readFileSync(path,'utf8')
mkdirSync('web/en',{recursive:true})
for(const lang of ['ja','en']){
  const en=lang==='en',prefix=en?'en/':''
  const t=(ja,eng)=>en?eng:ja
  const jobs=read('../jobs-bussei/dist/'+prefix+'index.html')
  const strip=jobs.match(/<nav class="bussei-strip".*?<\/nav>/s)[0]
    .replace(' aria-current="page"','').replace('>Statics</a>',' aria-current="page">Statics</a>')
  if(!strip.includes('features.bussei.jp/'+prefix)||!strip.includes('jobs.bussei.jp'))throw Error('Refresh the Jobs header first')
  const footer=jobs.match(/<footer class="site-links".*?<\/footer>/s)[0]
    .replace(' aria-current="page"','').replace('>Statics</a>',' aria-current="page">Statics</a>')
  if(!footer.includes('statics.bussei.jp'))throw Error('Build Jobs first')
  writeFileSync('web/'+prefix+'index.html',`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t('利用統計','Usage statistics')} | Bussei.jp</title>
<link rel="icon" href="/bussei.svg">
<link rel="stylesheet" href="/brand.css">
<link rel="stylesheet" href="/style.css">
<script type="module" src="/app.js"></script>
</head>
<body class="series-entrance">
${en?strip.replaceAll('>Statics<','>Statistics<'):strip}
<nav class="local-nav" aria-label="${t('利用統計','Statistics')}"><div class="wrap"><a href="/${prefix}">${t('Statics','Statistics')}</a><a href="#content">${t('ランキング','Rankings')}</a><a href="https://bussei.jp/${prefix}contact">${t('お問い合わせ','Contact')}</a></div></nav>
<main class="VPHome">
<div class="VPHero VPHomeHero">
<div class="top wrap"><div><h1 class="heading"><span class="text">Bussei ${t('Statics','Statistics')}</span></h1><p id="eyebrow">${t('閲覧数と人気ランキング','Page views, visitors and rankings')}</p><div id="date"></div></div>
<div id="period" class="switch">${[7,30,90].map(n=>'<button data-n="'+n+'" aria-pressed="'+(n===30)+'">'+n+t('日間',' days')+'</button>').join('')}</div></div>
</div>
<div class="wrap results">
<div id="alert" role="status"></div>
<div id="tabs"></div>
<div id="content"><p>${t('集計データを読み込んでいます…','Loading rankings…')}</p></div>
<p class="source">Google Analytics 4 <span id="updated"></span></p>
</div></main>
${en?footer.replaceAll('>Statics<','>Statistics<'):footer}
</body></html>
`)
}
