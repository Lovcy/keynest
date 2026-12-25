// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyFill, findFillTargets, readLoginFields } from '../../../../extension/lib/fill-fields'

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(html: string): HTMLFormElement {
  const container = document.createElement('div')
  container.innerHTML = html
  document.body.appendChild(container)
  const form = container.querySelector('form')
  if (form === null) throw new Error('测试夹具缺少 form')
  return form
}

describe('findFillTargets', () => {
  it('标准登录表单：密码框上方的文本框作为用户名目标', () => {
    mount('<form><input type="text" name="user" /><input type="password" name="pass" /></form>')

    const targets = findFillTargets(document)

    expect(targets).not.toBeNull()
    expect(targets?.username?.getAttribute('name')).toBe('user')
    expect(targets?.password.getAttribute('name')).toBe('pass')
  })

  it('autocomplete 优先于位置', () => {
    mount(
      '<form><input id="a" type="text" /><input id="b" type="text" autocomplete="username" /><input id="c" type="password" /></form>'
    )

    expect(findFillTargets(document)?.username?.id).toBe('b')
  })

  it('只有密码框时用户名目标为空', () => {
    mount('<form><input type="password" /></form>')

    const targets = findFillTargets(document)

    expect(targets?.username).toBeNull()
    expect(targets?.password).not.toBeNull()
  })

  it('多个密码框时取第一个可见的', () => {
    mount(
      '<form><input type="password" style="display: none" /><input type="password" id="visible" /></form>'
    )

    expect(findFillTargets(document)?.password.id).toBe('visible')
  })

  it('跳过禁用与只读的密码框', () => {
    mount('<form><input type="password" disabled /><input type="password" readonly /></form>')

    expect(findFillTargets(document)).toBeNull()
  })

  it('没有密码框时返回 null', () => {
    mount('<form><input type="text" /></form>')

    expect(findFillTargets(document)).toBeNull()
  })
})

describe('applyFill', () => {
  it('写入用户名与密码并派发 input 与 change', () => {
    const form = mount('<form><input type="text" /><input type="password" /></form>')
    const events: string[] = []
    form.addEventListener('input', () => events.push('input'))
    form.addEventListener('change', () => events.push('change'))

    expect(applyFill(document, { username: 'alice', password: 's3cret' })).toBe(true)

    const [username, password] = Array.from(form.querySelectorAll('input'))
    expect(username.value).toBe('alice')
    expect(password.value).toBe('s3cret')
    expect(events).toEqual(['input', 'change', 'input', 'change'])
  })

  it('只有密码框时只写入密码', () => {
    const form = mount('<form><input type="password" /></form>')

    applyFill(document, { username: 'alice', password: 's3cret' })

    expect(form.querySelector('input')?.value).toBe('s3cret')
  })

  it('不提交表单', () => {
    const form = mount('<form><input type="text" /><input type="password" /></form>')
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    form.addEventListener('submit', onSubmit)

    applyFill(document, { username: 'alice', password: 's3cret' })

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('没有密码框时返回 false 且不修改页面', () => {
    const form = mount('<form><input type="text" /></form>')

    expect(applyFill(document, { username: 'alice', password: 's3cret' })).toBe(false)
    expect(form.querySelector('input')?.value).toBe('')
  })

  it('React 受控输入框能感知填充', () => {
    const onChange = vi.fn()

    function ControlledForm() {
      const [value, setValue] = useState('')
      return (
        <form>
          <input
            type="text"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              onChange(event.target.value)
            }}
          />
          <input type="password" />
        </form>
      )
    }

    render(<ControlledForm />)

    applyFill(document, { username: 'alice', password: 's3cret' })

    expect(onChange).toHaveBeenCalledWith('alice')
  })
})

describe('readLoginFields', () => {
  it('读取登录表单的用户名与密码', () => {
    mount(
      '<form><input type="text" value="user@example.test" /><input type="password" value="001234" /></form>'
    )

    expect(readLoginFields(document)).toEqual({
      username: 'user@example.test',
      password: '001234'
    })
  })

  it('只有密码框时用户名为空字符串', () => {
    mount('<form><input type="password" value="secret" /></form>')

    expect(readLoginFields(document)).toEqual({ username: '', password: 'secret' })
  })

  it('没有密码框时返回 null', () => {
    mount('<form><input type="text" value="u" /></form>')

    expect(readLoginFields(document)).toBeNull()
  })

  it('不修改页面', () => {
    const form = mount(
      '<form><input type="text" value="u" /><input type="password" value="p" /></form>'
    )
    const before = form.innerHTML

    readLoginFields(document)

    expect(form.innerHTML).toBe(before)
  })
})
