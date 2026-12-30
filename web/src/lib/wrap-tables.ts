/** 內文的表格外面包一層可橫捲的 div（樣式見 index.css 的 .table-scroll）：
 *  欄位多的表格在手機上會超出畫面，外層又不能橫捲，右邊的欄位就看不到。
 *  不直接把 table 設成 display: block，否則桌面版的窄表格撐不滿欄寬。
 *  輸入是後端 sanitize 過的 HTML，<table> 一定成對 */
export function wrapTables(html: string): string {
  return html
    .replace(/<table\b/gi, '<div class="table-scroll"><table')
    .replace(/<\/table>/gi, '</table></div>')
}
