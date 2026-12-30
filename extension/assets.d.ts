// Vite 把带 `?inline` 的图片构造成 data URI，扩展开关与测试都需要这条声明。
declare module '*.png?inline' {
  const dataUrl: string
  export default dataUrl
}
