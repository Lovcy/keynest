# Spec Delta

## MODIFIED Requirements

### Requirement: 删除凭据确认

系统 SHALL 在删除凭据前二次确认，展示凭据名称和将一并移入回收站的账号项数量，SHALL NOT 展示密码、PIN、卡号或备注内容；取消后数据 SHALL 保持不变。确认后系统 SHALL 把该凭据移入回收站，而不是立即从 payload 移除。

#### Scenario: 确认删除
- **WHEN** 用户在确认框确认删除一个含 3 个账号项的凭据
- **THEN** 该凭据及其账号项移入回收站，首页不再显示该记录

#### Scenario: 取消删除
- **WHEN** 用户在删除确认框中选择取消
- **THEN** 凭据、账号项与其他数据保持不变

#### Scenario: 确认框不含秘密
- **WHEN** 删除确认框显示
- **THEN** 其中只出现凭据名称和账号项数量，不出现密码、PIN、完整卡号或备注

#### Scenario: 确认框说明可恢复
- **WHEN** 删除确认框显示
- **THEN** 文案说明该凭据可在回收站中恢复