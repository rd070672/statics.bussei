export const hosts={'bussei.jp':'portal','notes.bussei.jp':'notes','review.bussei.jp':'review','tools.bussei.jp':'tools','ai.bussei.jp':'ai'}
export const periods=[7,30,90]
export function windows(now=new Date()){
  // Exclude today. Assumes the GA property uses Asia/Tokyo.
  const date=i=>new Date(+now+9*3600000-86400000*i).toISOString().slice(0,10)
  return Object.fromEntries(periods.map(n=>[n,{
    current:{startDate:date(n),endDate:date(1)},
    previous:{startDate:date(n*2),endDate:date(n+1)}
  }]))
}
function key(site,path){
  return site+path.replace(/^\/en\//,'/').replace(/\/index\.html$/,'/').replace(/\.html$/,'').replace(/\/$/,'')
}
const eventNames=new Set(['link','internal','external','book','paper','interact','run','export',
  'depth_25','depth_50','depth_75','depth_90',...Object.values(hosts).map(site=>'to_'+site),
  'to_llm','to_jobs','to_statics'])
export function calendar(rows,{startDate,endDate}){
  const byDate=new Map(rows.map(row=>[row.date,row]))
  const days=[]
  for(let time=Date.parse(startDate);time<=Date.parse(endDate);time+=86400000){
    const date=new Date(time).toISOString().slice(0,10).replaceAll('-','')
    days.push(byDate.get(date)??{date,screenPageViews:0,activeUsers:0,missing:true})
  }
  return days
}
function publicEntry(p,byField=false){
  const entry=byField?{site:p.site,field:p.field}:{site:p.site,path:p.path,title:p.title,field:p.field}
  if(p.english)entry.english=byField?{field:p.english.field}:p.english
  return entry
}
export function summarize(catalog,raw,admin){
  const pages=catalog.map(p=>({...p,pv:0,old:0,users:0,seconds:0,events:{}}))
  const lookup=new Map(pages.map(p=>[key(p.site,p.path),p]))
  const page=r=>lookup.get(key(hosts[r.hostName],r.pagePath))
  for(const row of raw.pages){
    const p=page(row)
    if(!p) continue
    p.pv+=row.screenPageViews
    p.seconds+=row.userEngagementDuration||0
    p.users+=row.activeUsers||0
  }
  for(const row of raw.previous){
    const p=page(row)
    if(p) p.old+=row.screenPageViews
  }
  const fields=new Map()
  for(const p of pages){
    const id=p.site+'/'+p.field
    if(!fields.has(id)) fields.set(id,{...publicEntry(p,true),count:0,pv:0,old:0})
    const f=fields.get(id)
    f.count++
    f.pv+=p.pv
    f.old+=p.old
  }
  const sort=(a,b)=>b.pv-a.pv||a.field.localeCompare(b.field,'ja')
  const categories=[...fields.values()].sort(sort)
  if(!admin) {
    // No user breakdowns: only the period-wide visitor count is public.
    const articles=pages.filter(p=>['review','notes'].includes(p.site))
    const tools=pages.filter(p=>['tools','ai'].includes(p.site))
    const sum=list=>list.reduce((total,p)=>total+p.pv,0)
    const ranks=(list,min)=>list.filter(p=>p.pv>=min).sort(sort).slice(0,15)
      .map(p=>({...publicEntry(p),pv:p.pv}))
    const comparable=raw.comparable??false
    return {
      summary:{articles:sum(articles),tools:sum(tools),comparable,visitors:raw.visitors??null,
        daily:(raw.daily||[]).map(d=>d.missing?null:d.screenPageViews)},
      articles:ranks(articles,3),
      tools:ranks(tools,10),
      rising:comparable?pages.filter(p=>p.pv>=10 && p.pv>p.old)
        .sort((a,b)=>(b.pv-b.old)-(a.pv-a.old)||sort(a,b)).slice(0,15)
        .map(p=>({...publicEntry(p),pv:p.pv,gain:p.pv-p.old})):[],
      fields:categories.filter(f=>f.pv>=10).slice(0,15).map(p=>({...publicEntry(p,true),pv:p.pv}))
    }
  }
  const flow=new Map(), actions=new Map()
  for(const row of raw.events){
    const event=row.eventName.slice(3),source=hosts[row.hostName]
    if(!row.eventName.startsWith('bs_')||!eventNames.has(event)||!source)continue
    const p=page(row)
    if(p){
      const e=p.events[event]??={n:0,u:0}
      e.n+=row.eventCount
      e.u+=row.activeUsers
    }
    if(event.startsWith('to_')){
      const id=source+' → '+event.slice(3)
      flow.set(id,(flow.get(id)||0)+row.eventCount)
    }
    actions.set(event,(actions.get(event)||0)+row.eventCount)
  }
  const {previous,events,...rest}=raw
  return {...rest,pages:pages.sort(sort),fields:categories,flow:[...flow],actions:[...actions]}
}
export function assemble(catalog,ranges,reports,admin=false){
  const result={updated:new Date().toISOString(),periods:{}}
  if(admin) result.warnings=reports.warnings
  for(const [n,range] of Object.entries(ranges)) {
    result.periods[n]={...range.current,...summarize(catalog,reports.out[n],admin)}
    if(admin)result.periods[n].daily=calendar(reports.out[n].daily||[],range.current)
  }
  return result
}

// Rejoin titles from the current public catalog on Pages.
export function snapshot(data){
  const ranks={}
  for(const n of periods){
    const r=data.periods[n]
    ranks[n]=Object.fromEntries(['articles','tools','rising','fields'].map(k=>[
      k,r[k].slice(0,15).map(p=>k==='fields'?[p.site,p.field,p.pv]:
        k==='rising'?[p.site,p.path,p.pv,p.gain]:[p.site,p.path,p.pv])
    ]))
    ranks[n].summary=r.summary
  }
  return {updated:data.updated,endDate:data.periods[7].endDate,ranks}
}
export function restoreSnapshot(saved,catalog){
  const {updated,endDate,ranks}=saved
  if(new Date(updated).toISOString()!==updated || !/^\d{4}-\d{2}-\d{2}$/.test(endDate))throw Error('Invalid snapshot date')
  const ranges=windows(new Date(Date.parse(endDate)+86400000))
  if(ranges[7].current.endDate!==endDate)throw Error('Invalid period')
  const data={updated,periods:{}}
  for(const n of periods){
    const r=data.periods[n]={...ranges[n].current}
    // Older snapshots contain only ranks. Never present absent values as zeros.
    const summary=ranks[n].summary
    const count=v=>Number.isSafeInteger(v)&&v>=0
    if(summary){
      const {articles,tools,daily,comparable,visitors=null}=summary
      if(visitors!==null&&!count(visitors))throw Error('Invalid visitor count')
      if(!count(articles)||!count(tools)||typeof comparable!=='boolean'||
        !Array.isArray(daily)||daily.length!==n||!daily.every(v=>v===null||count(v)))
        throw Error('Invalid PV summary')
      r.summary={articles,tools,daily,comparable,visitors}
    }
    for(const k of ['articles','tools','rising','fields']){
      r[k]=ranks[n][k].slice(0,15).flatMap(([site,key,pv,gain])=>{
        const byField=k==='fields'
        const p=catalog.find(p=>p.site===site && (byField?p.field:p.path)===key)
        if(!p)return []
        const entry=publicEntry(p,byField)
        if(summary){
          if(!count(pv)||pv<(k==='articles'?3:10))throw Error('Invalid ranking PV')
          entry.pv=pv
          if(k==='rising'){
            if(!summary.comparable||!count(gain)||!gain||gain>pv)throw Error('Invalid PV gain')
            entry.gain=gain
          }
        }
        return [entry]
      })
    }
  }
  return data
}
