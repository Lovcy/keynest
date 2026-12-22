import appIcon from '../../assets/icon.png'

/** 认证页统一品牌标识：应用图标 + 产品名 + 本地加密说明。 */
export function BrandMark() {
  return (
    <div className="brand-lockup">
      <span className="brand-mark">
        <img src={appIcon} alt="" aria-hidden="true" />
      </span>
      <span className="brand-identity">
        <span className="brand-name">密码工作台</span>
        <span className="brand-hint">本地加密，离线可用</span>
      </span>
    </div>
  )
}
