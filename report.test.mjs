import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {windows,summarize,assemble,calendar,snapshot,restoreSnapshot} from './report.mjs'
import {readReports,configuration} from './google.mjs'
import {example} from './demo.mjs'
import {analyticsScript} from './instrument.mjs'
const catalog=JSON.parse(readFileSync('private/catalog.json','utf8'))
const ranges=windows(new Date('2026-12-31T15:01:00Z'))
const p=catalog.find(p=>p.site==='review')
const pages=[p,{...p,path:'/empty'}, {...p,path:'/small'}]
const row={pagePath:p.path,hostName:'review.bussei.jp',screenPageViews:7}
const raw={pages:[row,{...row,pagePath:'/en'+p.path+'.html'},{...row,pagePath:'/small',screenPageViews:9}],previous:[row],events:[{...row,eventName:'bs_to_tools',eventCount:3,activeUsers:2}],search:[{keys:['private-query']}]}
test('Ranking labels distinguish translated titles from English editions',()=>{
  const english={title:'Example article',field:'Materials Science',available:false}
  const entry={...p,english}
  const ranked=summarize([entry],raw,false)
  assert.deepEqual(ranked.articles[0].english,english)
  assert.deepEqual(ranked.fields[0].english,{field:english.field})
  const out=Object.fromEntries([7,30,90].map(n=>[n,{...raw,daily:Array(n).fill(row)}]))
  const data=assemble([entry],ranges,{out})
  const saved=snapshot(data)
  assert.ok(!JSON.stringify(saved).includes(english.title))
  const translated={...entry,english:{...english,available:true}}
  const restored=restoreSnapshot(saved,[translated]).periods[30]
  assert.deepEqual(restored.articles[0].english,translated.english)
  assert.equal(restored.articles[0].pv,ranked.articles[0].pv)
})
test('Japan time and adjacent period boundaries',()=>{
  assert.deepEqual(ranges[7].current,{startDate:'2026-12-25',endDate:'2026-12-31'})
  assert.equal(ranges[7].previous.endDate,'2026-12-24')
})
test('Keep gaps and leap days in the daily time series',()=>{
  const result=calendar([{date:'20240301',activeUsers:7,screenPageViews:8}],{startDate:'2024-02-28',endDate:'2024-03-01'})
  assert.deepEqual(result.map(x=>x.date),['20240228','20240229','20240301'])
  assert.deepEqual(result.map(x=>x.screenPageViews),[0,0,8])
  assert.equal(result[1].missing,true)
})
test('Directory and index aliases are combined and event names are limited to known actions',()=>{
  const other={...row,pagePath:'/en'+p.path+'/index.html'}
  const r=summarize(pages,{...raw,pages:[row,other],events:['bs_to_jobs','bs_to_statics','bs_unrecognized'].map(eventName=>({...other,eventName,activeUsers:1,eventCount:2}))},true)
  assert.equal(r.pages[0].pv,14)
  assert.deepEqual(r.flow,[['review → jobs',2],['review → statics',2]])
  assert.equal(r.actions.length,2)
})
test('Partial settings must not produce demo results',t=>{
  const keys=['GA4_PROPERTY_ID','GOOGLE_SERVICE_ACCOUNT_JSON','GOOGLE_APPLICATION_CREDENTIALS']
  const old=keys.map(k=>process.env[k])
  t.after(()=>keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i]}))
  for(const k of keys)delete process.env[k]
  assert.equal(configuration(),'missing')
  process.env.GA4_PROPERTY_ID='123'
  assert.equal(configuration(),'invalid')
  process.env.GOOGLE_APPLICATION_CREDENTIALS='example'
  assert.equal(configuration(),'ready')
})
test('Combine translations, keep zero rows in denominator, count clicks separately',()=>{
  const r=summarize(pages,raw,true)
  assert.equal(r.pages[0].pv,14)
  assert.equal(r.pages[0].old,7)
  assert.equal(r.fields[0].count,3)
  assert.equal(r.fields[0].pv,23)
  assert.deepEqual(r.flow,[['review → tools',3]])
  assert.equal(r.pages[0].events.to_tools.u,2)
})
test('Public ranks expose only eligible PV and include unlisted pages in shares',()=>{
  const d=summarize(pages,{...raw,pages:[...raw.pages.slice(0,2),{...raw.pages[2],screenPageViews:2}]},false)
  assert.equal(d.articles.length,1)
  assert.deepEqual(d.articles[0],{...p,pv:14})
  assert.equal(d.summary.articles,16)
  assert.equal(d.fields[0].pv,16)
  assert.doesNotMatch(JSON.stringify(d),/small|private-query|eventCount|screenPageViews|activeUsers|"old"|bs_to_tools/)
})
test('Article cutoff, tool cutoff and prior-period coverage',()=>{
  const t={...p,site:'tools',path:'/simulation'}
  const tool={hostName:'tools.bussei.jp',pagePath:t.path,screenPageViews:10}
  const input={pages:[{...row,screenPageViews:3},tool],previous:[{...tool,screenPageViews:6}]}
  const d=summarize([p,t],input,false)
  assert.equal(d.articles[0].pv,3)
  assert.equal(d.tools[0].pv,10)
  assert.deepEqual(d.rising,[])
  assert.equal(summarize([p,t],{...input,comparable:true},false).rising[0].gain,4)
  tool.screenPageViews=9
  assert.deepEqual(summarize([p,t],input,false).tools,[])
})
test('Offline public build restores rankings and original dates without raw GA4 data',()=>{
  const data=assemble(catalog,ranges,example(catalog,ranges))
  const saved=snapshot(data)
  assert.doesNotMatch(JSON.stringify(saved),/screenPageViews|eventCount|activeUsers|query|title|private/)
  assert.deepEqual(restoreSnapshot(saved,catalog),data)
  assert.ok(saved.ranks[30].summary.visitors>0)
  for(const value of [-1,1.5,'12']){
    saved.ranks[30].summary.visitors=value
    assert.throws(()=>restoreSnapshot(saved,catalog),/Invalid visitor count/)
  }
  saved.ranks[30].summary.visitors=0
  assert.equal(restoreSnapshot(saved,catalog).periods[30].summary.visitors,0)
  delete saved.ranks[30].summary.visitors
  assert.equal(restoreSnapshot(saved,catalog).periods[30].summary.visitors,null)
  assert.deepEqual(restoreSnapshot(saved,[]).periods[30].tools,[])
  assert.throws(()=>restoreSnapshot({...saved,endDate:'wrong'},catalog))
  saved.ranks[30].summary.daily[0]='private'
  assert.throws(()=>restoreSnapshot(saved,catalog),/Invalid PV/)
  delete saved.ranks[30].summary
  saved.ranks[30].articles=saved.ranks[30].articles.map(pair=>pair.slice(0,2))
  assert.equal(restoreSnapshot(saved,catalog).periods[30].articles[0].pv,undefined)
})
test('Public API requests never request event data or search',async()=>{
  process.env.GA4_PROPERTY_ID='1234'
  const calls=[]
  const mock=async(url,q)=>{
    assert.ok(url.endsWith('/1234:runReport'))
    calls.push(q)
    if(!q.dimensions.length)return {rows:[{metricValues:[{value:'37'}]}]}
    if(q.dimensions[0].name==='date')return {rows:Array.from({length:14},(_,i)=>({
      dimensionValues:[{value:String(20261218+i)}],metricValues:[{value:'50'}]
    }))}
    return {rowCount:2,rows:[{dimensionValues:[{value:row.hostName},{value:p.path}],metricValues:[{value:'7'}]}]}
  }
  const result=await readReports(ranges,false,mock,'stub')
  assert.equal(calls.length,16)
  assert.ok(calls.every(c=>c.metrics.length===1&&c.metrics[0].name===(c.dimensions.length?'screenPageViews':'totalUsers')&&c.dimensionFilter.andGroup.expressions[0].filter.inListFilter.values.length===5))
  assert.deepEqual(calls.filter(c=>!c.dimensions.length).map(c=>c.dateRanges[0]),Object.values(ranges).map(w=>w.current))
  const data=assemble(catalog,ranges,result).periods
  assert.deepEqual(Object.values(data).map(d=>d.summary.visitors),[37,37,37])
  assert.equal(data[30].articles.length,1)
  assert.equal(data[30].summary.daily[0],null)
  assert.equal(data[30].summary.daily.at(-1),50)
  assert.equal(data[30].summary.comparable,false)
  assert.equal(data[7].summary.comparable,true)
})
test('Admin API tolerates missing rows and optional Search Console',async()=>{
  process.env.GA4_PROPERTY_ID='1234'
  process.env.SEARCH_CONSOLE_SITE='sc-domain:bussei.jp'
  const result=await readReports(ranges,true,async(url,q)=>{
    if(url.includes('webmasters'))return {rows:[{keys:['query']}]}
    if(q.dimensions[0]?.name==='pageReferrer')return {rowCount:2,rows:['page_view','bs_to_tools'].map(event=>({
      dimensionValues:['https://review.bussei.jp/?hidden=1','notes.bussei.jp',event].map(value=>({value})),
      metricValues:[{value:'4'}]
    }))}
    return {}
  },'stub')
  const r=assemble(catalog,ranges,result,true).periods[7]
  assert.equal(r.search[0].keys[0],'query')
  assert.deepEqual(r.routes,[['review → notes → tools',4]])
  assert.deepEqual(r.arrivals,[['review → notes',4]])
  assert.doesNotMatch(JSON.stringify(r),/hidden=1/)
  assert.equal(r.pages.length,catalog.length)
})
test('All periods available and production host check injected',()=>{
  const data=assemble(catalog,ranges,example(catalog,ranges),true)
  assert.deepEqual(Object.keys(data.periods),['7','30','90'])
  assert.equal(data.periods[30].daily.length,30)
  const code=analyticsScript('https://bussei.jp')
  assert.ok(code.includes('w.location.origin !== "https://bussei.jp"'))
  assert.doesNotMatch(code,/page_view|formData|target\.value|\.files\b/)
})
