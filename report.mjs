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
    if(!fields.has(id)) fields.set(id,{site:p.site,field:p.field,count:0,pv:0,old:0})
    const f=fields.get(id)
    f.count++
    f.pv+=p.pv
    f.old+=p.old
  }
  const sort=(a,b)=>b.pv-a.pv||a.field.localeCompare(b.field,'ja')
  const categories=[...fields.values()].sort(sort)
  if(!admin) {
    // Explicit allowlist. No GA strings, search terms, raw counts, or source URLs.
    const eligible=pages.filter(p=>p.pv>=10).sort(sort)
    const ranks=list=>list.slice(0,15).map(({site,path,title,field})=>({site,path,title,field}))
    return {
      articles:ranks(eligible.filter(p=>['review','notes'].includes(p.site))),
      tools:ranks(eligible.filter(p=>['tools','ai'].includes(p.site))),
      rising:ranks(eligible.filter(p=>p.pv>p.old).sort((a,b)=>(b.pv-b.old)-(a.pv-a.old))),
      fields:categories.filter(f=>f.pv>=10).slice(0,15).map(({site,field})=>({site,field}))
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

// Store only the ordered identifiers. Rejoin titles from the current public catalog on Pages.
export function snapshot(data){
  const ranks={}
  for(const n of periods){
    const r=data.periods[n]
    ranks[n]=Object.fromEntries(['articles','tools','rising','fields'].map(k=>[
      k,r[k].slice(0,15).map(p=>[p.site,k==='fields'?p.field:p.path])
    ]))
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
    for(const k of ['articles','tools','rising','fields']){
      r[k]=ranks[n][k].slice(0,15).flatMap(([site,key])=>{
        const byField=k==='fields'
        const p=catalog.find(p=>p.site===site && (byField?p.field:p.path)===key)
        if(!p)return []
        return [byField?{site,field:p.field}:{site,path:p.path,title:p.title,field:p.field}]
      })
    }
  }
  return data
}
