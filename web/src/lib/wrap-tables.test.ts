import { expect, it } from 'vitest'
import { wrapTables } from './wrap-tables'

it('表格外面包一層可橫捲的容器，其他內容不動', () => {
  expect(wrapTables('<p>a</p><table id="t"><tbody><tr><td>1</td></tr></tbody></table><p>b</p>'))
    .toBe('<p>a</p><div class="table-scroll"><table id="t"><tbody><tr><td>1</td></tr></tbody></table></div><p>b</p>')
  expect(wrapTables('<p>table</p>')).toBe('<p>table</p>')
})
