import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {windows,summarize,assemble} from './report.mjs'
import {readReports} from './google.mjs'
import {example} from './demo.mjs'
import {analyticsScript} from './instrument.mjs'
const catalog=JSON.parse(readFileSync('private/catalog.json','utf8'))
const ranges=windows(new Date('2026-12-31T15:01:00Z'))
const p=catalog.find(p=>p.site==='review')
const pages=[p,{...p,path:'/empty'}, {...p,path:'/small'}]
const row={pagePath:p.path,hostName:'review.bussei.jp',screenPageViews:7}
const raw={pages:[row,{...row,pagePath:'/en'+p.path+'.html'},{...row,pagePath:'/small',screenPageViews:9}],previous:[row],events:[{...row,eventName:'bs_to_tools',eventCount:3,activeUsers:2}],search:[{keys:['private-query']}]}
test('Japan time and adjacent period boundaries',()=>{
  assert.deepEqual(ranges[7].current,{startDate:'2026-12-25',endDate:'2026-12-31'})
  assert.equal(ranges[7].previous.endDate,'2026-12-24')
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
test('Public allowlist strips low counts, queries, events and numeric metrics',()=>{
  const d=summarize(pages,raw,false)
  assert.equal(d.articles.length,1)
  assert.deepEqual(d.articles[0],p)
  assert.doesNotMatch(JSON.stringify(d),/small|private-query|eventCount|screenPageViews|activeUsers|"pv"|bs_to_tools/)
})
test('Public API requests never request event data or search',async()=>{
  process.env.GA4_PROPERTY_ID='1234'
  const calls=[]
  const mock=async(url,q)=>{
    assert.ok(url.endsWith('/1234:runReport'))
    calls.push(q)
    return {rowCount:2,rows:[{dimensionValues:[{value:row.hostName},{value:p.path}],metricValues:[{value:'7'}]}]}
  }
  const result=await readReports(ranges,false,mock,'stub')
  assert.equal(calls.length,12)
  assert.ok(calls.every(c=>c.metrics.length===1&&c.metrics[0].name==='screenPageViews'&&c.dimensionFilter.andGroup.expressions[0].filter.inListFilter.values.length===5))
  assert.equal(assemble(catalog,ranges,result).periods[30].articles.length,1)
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
