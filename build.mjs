import {analyticsScript} from './instrument.mjs'
import {existsSync,mkdirSync,readFileSync,copyFileSync,writeFileSync,renameSync} from 'node:fs'
import {windows,assemble,snapshot,restoreSnapshot} from './report.mjs'
import {configured,readReports} from './google.mjs'
import {writeSitemap} from './sitemap.mjs'

const catalog=JSON.parse(readFileSync('private/catalog.json','utf8'))
const file='public-ranks.json'
const save=process.argv.includes('--snapshot')
let data
if(configured()){
  const ranges=windows()
  const reports=await readReports(ranges,false)
  if(!reports.out[90].pages.some(p=>p.screenPageViews>0))throw Error('GA4 に対象サイトの PV がありません')
  data=assemble(catalog,ranges,reports)
  if(save){
    const next=snapshot(data)
    if(existsSync(file)){
      const last=JSON.parse(readFileSync(file,'utf8'))
      if(last.endDate===next.endDate && JSON.stringify(last.ranks)===JSON.stringify(next.ranks))next.updated=last.updated
    }
    data=restoreSnapshot(next,catalog)
    writeFileSync('private/ranks.tmp',JSON.stringify(next,null,2)+'\n')
    renameSync('private/ranks.tmp',file)
  }
}else if(save){
  throw Error('公開順位の更新には GA4 の接続設定が必要です。')
}else{
  if(process.env.GA4_PROPERTY_ID||process.env.GOOGLE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_APPLICATION_CREDENTIALS)
    throw Error('GA4 の接続設定が一部不足しています。')
  if(existsSync(file)){
    data=restoreSnapshot(JSON.parse(readFileSync(file,'utf8')),catalog)
    console.log('保存済みの公開順位を使用します。集計最終日',data.periods[7].endDate)
  }else{
    const inventory=['review','notes','tools','ai'].map(site=>{
      const pages=catalog.filter(p=>p.site===site)
      const fields=new Map()
      for(const p of pages)fields.set(p.field,(fields.get(p.field)||0)+1)
      const labels=Object.fromEntries(pages.map(p=>[p.field,p.english?.field]))
      return {site,count:pages.length,fields:[...fields].sort((a,b)=>b[1]-a[1]).map(([field,n])=>[field,n,labels[field]])}
    })
    data={updated:new Date().toISOString(),inventory}
    console.log('GA4 未接続。公開目次の件数だけを表示します。')
  }
}
mkdirSync('dist',{recursive:true})
mkdirSync('dist/en',{recursive:true})
const pages=['index.html','en/index.html']
for(const name of [...pages,'measurement.html','app.js','style.css','brand.css','particles.png','bussei.svg','CNAME'])copyFileSync('web/'+name,'dist/'+name)
for(const page of pages){
  const file='dist/'+page
  writeFileSync(file,readFileSync(file,'utf8').replace('</head>',()=>'<script>'+analyticsScript('https://statics.bussei.jp')+'</script></head>'))
}
writeFileSync('dist/ranking.json',JSON.stringify(data))
writeSitemap('dist',pages)
