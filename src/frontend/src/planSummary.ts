import type {DashboardRow} from "./api"

export function commercialSummary(rows:Pick<DashboardRow,'state'|'opportunities'>[]){
  const linked=rows.filter(r=>r.state!=='cancelled').flatMap(r=>r.opportunities??[])
  const items=[...new Map(linked.map(o=>[o.id,o])).values()]
  const amounts=items.flatMap(o=>o.estimatedAmount==null?[]:[o.estimatedAmount])
  const requests=items.filter(o=>o.quoteRequestId!=null)
  return {
    items,estimated:amounts.length?amounts.reduce((sum,n)=>sum+n,0):null,
    missing:items.length-amounts.length,
    requests:new Set(requests.map(o=>o.quoteRequestId)).size,
    issued:new Set(requests.filter(o=>o.quoteStatus==='issued').map(o=>o.quoteRequestId)).size
  }
}

export function summarize(rows:Pick<DashboardRow,'state'|'overdue'|'visits'>[]){
  const active=rows.filter(r=>r.state!=='cancelled')
  const total=active.length
  const approved=active.filter(r=>r.state==='approved').length
  const review=active.filter(r=>r.state==='review').length
  const overdue=active.filter(r=>r.overdue&&['open','returned'].includes(r.state)).length
  return {total,approved,review,overdue,pending:total-approved-review-overdue,
    percent:total?Math.round(1000*approved/total)/10:null,
    visits:new Set(active.flatMap(r=>r.visits)).size}
}
