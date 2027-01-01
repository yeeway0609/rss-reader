export function wrapTables(html: string): string {
  return html
    .replace(/<table\b/gi, '<div class="table-scroll"><table')
    .replace(/<\/table>/gi, '</table></div>')
}
