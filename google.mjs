import { sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { calendar, hosts } from './report.mjs'

export function configured() {
  return Boolean(process.env.GA4_PROPERTY_ID && (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.GOOGLE_SERVICE_ACCOUNT_JSON))
}
export function configuration(){
  if(configured())return /^\d+$/.test(process.env.GA4_PROPERTY_ID)?'ready':'invalid'
  return process.env.GA4_PROPERTY_ID||process.env.GOOGLE_APPLICATION_CREDENTIALS||process.env.GOOGLE_SERVICE_ACCOUNT_JSON?'invalid':'missing'
}
export async function post(url,body,token) {
  const res=await fetch(url,{
    method:'POST',signal:AbortSignal.timeout(45000),
    headers:token?{Authorization:'Bearer '+token,'Content-Type':'application/json'}:{},
    body:token?JSON.stringify(body):body
  })
  if(!res.ok) {
    const failure=Error(new URL(url).hostname+' HTTP '+res.status)
    const detail=await res.json().catch(()=>null)
    const error=detail?.error
    if(error?.details?.some(d=>d.reason==='SERVICE_DISABLED'))failure.reason='api_disabled'
    else if(/(?:insufficient|not have sufficient) permissions for this property/i.test(error?.message||''))failure.reason='property_access'
    else if(error?.details?.some(d=>d.reason==='ACCESS_TOKEN_SCOPE_INSUFFICIENT'))failure.reason='scope'
    throw failure
  }
  return res.json()
}
export async function authorize(search,sheets=false) {
  const key=JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS,'utf8'))
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
  const aud='https://oauth2.googleapis.com/token'
  const scope='https://www.googleapis.com/auth/analytics.readonly'+(search?' https://www.googleapis.com/auth/webmasters.readonly':'')+(sheets?' https://www.googleapis.com/auth/spreadsheets.readonly':'')
  const iat=Math.floor(Date.now()/1000)
  const jwt=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:key.client_email,scope,aud,iat,exp:iat+3500})
  const assertion=jwt+'.'+sign('RSA-SHA256',Buffer.from(jwt),key.private_key).toString('base64url')
  const res=await post(aud,new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}))
  if(!res.access_token) throw Error('OAuth')
  return res.access_token
}
export async function readReports(ranges,admin,send=post,token=null,oauth=null) {
  const property=process.env.GA4_PROPERTY_ID
  if(!/^\d+$/.test(property)) throw Error('GA4_PROPERTY_ID')
  const search=admin && process.env.SEARCH_CONSOLE_SITE
  token ??= await authorize(search)
  const url='https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport'
  const filter=(fieldName,values)=>({filter:{fieldName,inListFilter:{values}}})
  const warnings=new Set()
  async function report(range,dims,metrics,extra) {
    const expressions=[filter('hostName',Object.keys(hosts))]
    if(extra) expressions.push(extra)
    const rows=[]
    while(true){
      const res=await send(url,{
        dateRanges:[range],dimensions:dims.map(name=>({name})),metrics:metrics.map(name=>({name})),
        dimensionFilter:{andGroup:{expressions}},limit:'50000',offset:String(rows.length),
        orderBys:dims.map(dimensionName=>({dimension:{dimensionName}}))
      },token)
      if(res.metadata?.dataLossFromOtherRow || res.metadata?.subjectToThresholding || res.metadata?.samplingMetadatas?.length)
        warnings.add('GA4 の集約・しきい値・サンプリングが適用される場合があります。')
      for(const r of res.rows||[]) {
        const row={}
        dims.forEach((k,i)=>row[k]=r.dimensionValues[i].value)
        metrics.forEach((k,i)=>row[k]=Number(r.metricValues[i].value))
        rows.push(row)
      }
      if(!res.rows?.length || res.rowCount==null || rows.length>=res.rowCount) return rows
    }
  }
  const out={}
  // One site-wide time series covers all current and comparison windows.
  const windows=Object.values(ranges)
  const daily=admin?null:await report({
    startDate:windows.map(w=>w.previous.startDate).sort()[0],
    endDate:windows.map(w=>w.current.endDate).sort().at(-1)
  },['date'],['screenPageViews'])
  for(const [days,{current,previous}] of Object.entries(ranges)){
    const q=(d,m,e)=>report(current,d,m,e)
    const path=['hostName','pagePath']
    const pv=['screenPageViews']
    const r=out[days]={}
    r.pages=await q(path,admin?[...pv,'activeUsers','userEngagementDuration']:pv)
    r.previous=await report(previous,path,pv)
    if(!admin){
      // Let GA4 deduplicate across all five hosts and the full date range.
      r.visitors=(await q([],['totalUsers']))[0]?.totalUsers??null
      r.daily=calendar(daily,current)
      r.comparable=[...r.daily,...calendar(daily,previous)].every(day=>!day.missing)
      continue
    }
    const totals=[...pv,'activeUsers','sessions','engagementRate','userEngagementDuration']
    r.total=(await q([],totals))[0]||{}
    r.before=(await report(previous,[],totals))[0]||{}
    r.daily=await q(['date'],[...pv,'activeUsers'])
    r.hours=await q(['dayOfWeek','hour'],pv)
    r.events=await q([...path,'eventName'],['eventCount','activeUsers'],
      {orGroup:{expressions:[{filter:{fieldName:'eventName',stringFilter:{matchType:'BEGINS_WITH',value:'bs_'}}},filter('eventName',['affiliate_click','paper_click'])]}})
    for(const e of r.events){
      if(e.eventName==='paper_click')e.eventName='bs_paper'
      if(e.eventName==='affiliate_click')e.eventName='bs_book'
    }
    // Collapse referrers to site labels before returning any results to the browser.
    const moves=await q(['pageReferrer','hostName','eventName'],['eventCount'],
      {andGroup:{expressions:[
        filter('eventName',['page_view',...[...Object.values(hosts),'llm','jobs','statics'].map(s=>'bs_to_'+s)]),
        {filter:{fieldName:'pageReferrer',stringFilter:{matchType:'PARTIAL_REGEXP',value:'^https?://((notes|review|tools|ai)\\.)?bussei\\.jp/'}}}
      ]}})
    r.arrivals=[]
    r.routes=[]
    const arrivals=new Map(),routes=new Map()
    for(const m of moves){
      let src
      try{src=hosts[new URL(m.pageReferrer).hostname]}catch{continue}
      const via=hosts[m.hostName]
      if(!src||!via||src===via)continue
      const view=m.eventName==='page_view'
      const id=src+' → '+via+(view?'':' → '+m.eventName.slice(6))
      const counts=view?arrivals:routes
      counts.set(id,(counts.get(id)||0)+m.eventCount)
    }
    r.arrivals=[...arrivals]
    r.routes=[...routes]
    for(const dim of ['sessionDefaultChannelGroup','country','deviceCategory','operatingSystem','newVsReturning','hostName']){
      r[dim]=await q([dim],['sessions','activeUsers',...pv])
    }
    if(search) {
      try {
        const result=await send('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(search)+'/searchAnalytics/query',
          {...current,dimensions:['query'],rowLimit:250},oauth?.connected()?await oauth.searchToken():token)
        r.search=result.rows||[]
      } catch {warnings.add('Search Console 取得失敗。サイト名と閲覧権限を確認してください。')}
    }
  }
  return {out,warnings:[...warnings]}
}
