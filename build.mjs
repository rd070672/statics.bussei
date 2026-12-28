import {mkdirSync,readFileSync,copyFileSync,writeFileSync} from 'node:fs'
import {windows,assemble} from './report.mjs'
import {configured,readReports} from './google.mjs'

const catalog=JSON.parse(readFileSync('private/catalog.json','utf8'))
let data
if(configured()){
  const ranges=windows()
  const reports=await readReports(ranges,false)
  if(!reports.out[90].pages.some(p=>p.screenPageViews>0))throw Error('GA4 に対象サイトの PV がありません')
  data=assemble(catalog,ranges,reports)
}else{
  if(process.env.GA4_PROPERTY_ID||process.env.GOOGLE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_APPLICATION_CREDENTIALS)
    throw Error('GA4 の接続設定が一部不足しています。')
  const inventory=['review','notes','tools','ai'].map(site=>{
    const pages=catalog.filter(p=>p.site===site)
    const fields=new Map()
    for(const p of pages)fields.set(p.field,(fields.get(p.field)||0)+1)
    return {site,count:pages.length,fields:[...fields].sort((a,b)=>b[1]-a[1])}
  })
  data={updated:new Date().toISOString(),inventory}
  console.log('GA4 未接続。公開目次の件数だけを表示します。')
}
mkdirSync('dist',{recursive:true})
mkdirSync('dist/en',{recursive:true})
copyFileSync('web/en/index.html','dist/en/index.html')
for(const name of ['index.html','app.js','style.css','brand.css','particles.png','bussei.svg','CNAME'])copyFileSync('web/'+name,'dist/'+name)
writeFileSync('dist/ranking.json',JSON.stringify(data))
