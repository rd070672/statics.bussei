import {mkdirSync,readFileSync,copyFileSync,writeFileSync} from 'node:fs'
import {windows,assemble} from './report.mjs'
import {configured,readReports} from './google.mjs'

if(!configured()) throw Error('GA4 未設定。公開を中止しました。')
const catalog=JSON.parse(readFileSync('private/catalog.json','utf8'))
const ranges=windows()
const reports=await readReports(ranges,false)
if(!reports.out[90].pages.some(p=>p.screenPageViews>0))throw Error('GA4 に対象サイトの PV がありません')
const data=assemble(catalog,ranges,reports)
mkdirSync('dist',{recursive:true})
mkdirSync('dist/en',{recursive:true})
copyFileSync('web/en/index.html','dist/en/index.html')
for(const name of ['index.html','app.js','style.css','brand.css','particles.png','bussei.svg','CNAME'])copyFileSync('web/'+name,'dist/'+name)
writeFileSync('dist/ranking.json',JSON.stringify(data))
