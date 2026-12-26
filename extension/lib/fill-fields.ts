/**
 * 登录表单字段定位与填充。
 *
 * 纯 DOM 逻辑，不依赖 chrome.*，可单测。只在用户明确确认填充后被调用。
 */

export interface FillTargets {
  username: HTMLInputElement | null
  password: HTMLInputElement
}

export interface FillValues {
  username?: string
  password: string
}

/** 可作为用户名目标的输入框类型。 */
const USERNAME_TYPES: ReadonlySet<string> = new Set(['text', 'email', 'tel'])

function isHidden(input: HTMLInputElement): boolean {
  if (input.hidden || input.type === 'hidden') return true
  if (input.getAttribute('aria-hidden') === 'true') return true

  const view = input.ownerDocument.defaultView
  if (view === null) return false

  const style = view.getComputedStyle(input)
  return (
    style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
  )
}

function isFillable(input: HTMLInputElement): boolean {
  return !input.disabled && !input.readOnly && !isHidden(input)
}

function isUsernameAutocomplete(value: string): boolean {
  return value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .some((token) => token === 'username' || token === 'email')
}

function isUsernameCandidate(input: HTMLInputElement): boolean {
  return USERNAME_TYPES.has(input.type.toLowerCase())
}

function pickPasswordField(doc: Document): HTMLInputElement | null {
  const candidates = Array.from(doc.querySelectorAll('input')).filter(
    (input) => input.type === 'password' && isFillable(input)
  )
  return candidates[0] ?? null
}

function pickUsernameField(doc: Document, password: HTMLInputElement): HTMLInputElement | null {
  const scope: ParentNode = password.form ?? doc
  const all = Array.from(scope.querySelectorAll('input'))
  const candidates = all.filter(
    (input) => input !== password && isUsernameCandidate(input) && isFillable(input)
  )
  if (candidates.length === 0) return null

  const autocompleteMatch = candidates.find((input) => isUsernameAutocomplete(input.autocomplete))
  if (autocompleteMatch !== undefined) return autocompleteMatch

  // 没有 autocomplete 提示时，取 DOM 顺序中位于密码框之前、最近的文本类输入框。
  const passwordIndex = all.indexOf(password)
  const beforePassword = candidates.filter((input) => all.indexOf(input) < passwordIndex)
  return beforePassword[beforePassword.length - 1] ?? null
}

/**
 * 定位密码框与用户名框。
 *
 * 优先 `autocomplete` 属性，其次输入框类型与 DOM 位置。找不到密码框时返回 null。
 */
export function findFillTargets(doc: Document): FillTargets | null {
  const password = pickPasswordField(doc)
  if (password === null) return null
  return { username: pickUsernameField(doc, password), password }
}

function writeValue(input: HTMLInputElement, value: string): void {
  input.focus()

  // React 等框架在元素实例上劫持了 value setter，直接赋值不会触发框架的 onChange；
  // 走原型 setter 再派发事件，受控组件才能感知变更。
  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(input) as object,
    'value'
  )
  if (descriptor?.set === undefined) {
    input.value = value
  } else {
    descriptor.set.call(input, value)
  }

  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

/**
 * 把用户名与密码写入页面。不提交表单。
 *
 * @returns 是否找到密码框并完成写入。
 */
export function applyFill(doc: Document, values: FillValues): boolean {
  const targets = findFillTargets(doc)
  if (targets === null) return false

  if (targets.username !== null && values.username !== undefined) {
    writeValue(targets.username, values.username)
  }
  writeValue(targets.password, values.password)
  return true
}

export interface LoginFields {
  username: string
  password: string
}

/**
 * 只读地读取当前页面登录表单的用户名与密码，供 popup 的保存表单预填。
 *
 * 与填充复用同一套字段定位规则；不修改页面、不派发事件。
 * 找不到密码框时返回 null。
 */
export function readLoginFields(doc: Document): LoginFields | null {
  const targets = findFillTargets(doc)
  if (targets === null) return null
  return {
    username: targets.username?.value ?? '',
    password: targets.password.value
  }
}
