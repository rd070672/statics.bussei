import {hosts} from './report.mjs'
// Synthetic counts for local UI testing only.
export function example(catalog,ranges) {
  const out={}
  for(const [days,{current}] of Object.entries(ranges)){
    let seed=357+Number(days)
    const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
    const r=out[days]={pages:[],previous:[],daily:[],comparable:true,hours:[],events:[]}
    let views=0,old=0
    for(const p of catalog) {
      const hostName=Object.keys(hosts).find(h=>hosts[h]===p.site)
      const page={hostName,pagePath:p.path}
      const pv=Math.floor(days*(p.site==='tools'?32:13)*rnd()**6)
      const users=Math.ceil(pv*.65),prev=Math.floor(pv*(.35+rnd()))
      views+=pv
      old+=prev
      r.pages.push({...page,screenPageViews:pv,activeUsers:users,userEngagementDuration:Math.floor(pv*(20+120*rnd()))})
      r.previous.push({...page,screenPageViews:prev})
      const event=(name,n,u=n)=>r.events.push({...page,eventName:'bs_'+name,eventCount:Math.floor(n),activeUsers:Math.floor(u)})
      if(!pv)continue
      const clicks=users*rnd()*.35
      event('link',clicks,clicks*.9)
      event('to_'+(p.site==='tools'?'notes':'tools'),clicks*.52)
      event('paper',clicks*.28)
      event('book',clicks*.2)
      const depth=.4+rnd()*.6
      for(const n of [25,50,75,90])event('depth_'+n,users*depth*(1-n/135))
      if(['ai','tools'].includes(p.site)){
        const count=users*rnd()*.88
        event('interact',count)
        if(/phase-field|micromagnetics|monte-carlo|dft|md|neb|mae/.test(p.path))event('run',count*1.8,count*.75)
        event('export',count*.23)
      }
    }
    const totals=pv=>({screenPageViews:pv,sessions:Math.round(pv*.51),activeUsers:Math.round(pv*.37),engagementRate:.5+rnd()*.3})
    r.total=totals(views)
    r.visitors=Math.round(views*.42)
    r.before=totals(old)
    r.arrivals=[['review → notes',days*8],['notes → tools',days*13],['portal → review',days*22]]
    r.routes=[['review → notes → tools',days*3],['portal → review → notes',days*4]]
    let left=views
    for(let i=0;i<days;i++){
      const date=new Date(Date.parse(current.startDate)+i*86400000)
      const pv=i==days-1?left:Math.min(left,Math.round(left/(days-i)*(.72+rnd()*.56)))
      r.daily.push({date:date.toISOString().slice(0,10).replaceAll('-',''),screenPageViews:pv,activeUsers:Math.floor(pv*.39)})
      left-=pv
    }
    for(let d=0;d<7;d++)for(let h=0;h<24;h++)r.hours.push({dayOfWeek:d,hour:h,screenPageViews:Math.floor(views/90*(.3+rnd())*(d%6?.95:.48)*Math.exp(-((h-15)**2)/58))})
    const segments={country:['日本','米国','ドイツ','韓国'],operatingSystem:['Windows','iOS','macOS','Android'],deviceCategory:['desktop','mobile','tablet'],sessionDefaultChannelGroup:['Organic Search','Direct','Referral','Organic Social'],newVsReturning:['new','returning'],hostName:Object.keys(hosts)}
    for(const [key,names] of Object.entries(segments))r[key]=names.map((name,i)=>({[key]:name,...totals(Math.round(views*(names.length-i)*2/names.length/(names.length+1)))}))
    r.search=['状態図 読み方','XAFS 試料厚さ','磁性材料','機械学習'].map((name,i)=>({keys:[name],clicks:days*(5-i),impressions:days*30,ctr:(5-i)/30,position:1.3+i}))
  }
  return {out,warnings:[]}
}
