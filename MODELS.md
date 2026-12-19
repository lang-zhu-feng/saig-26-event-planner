# 模型、地图与运行组件

## 正式工程

正式模式不调用在线模型，无需下载权重，无需配置 API 密钥。brief.py 用本地规则识别常见中文数量、米与毫米，再由设计师确认。未识别的项目留空。geometry.py 校验平面边界、入口、禁区、旋转占地和计价，visual.py 使用 NumPy 与 Pillow 计算透视、绘制效果图和打包。图内保留“布置示意 · AI 辅助生成”和 PNG 标识。照片、平面、真实简报、地点、价格以及客户回复都不进入模型请求。

## 可选的隔离验收

| 项目 | 说明 |
| --- | --- |
| 提供方 | [DeepSeek 开放平台](https://platform.deepseek.com/) · [官方 API 文档](https://api-docs.deepseek.com/zh-cn/) |
| 服务 | HTTPS POST 到 `https://api.deepseek.com/chat/completions`，实现见 deepseek_local.py。禁用重定向，超时 30 秒 |
| 模型 | 默认请求名 `deepseek-flash`，可用 SAIG_DS_MODEL 指定平台账户可用的模型名。上轮真实响应中返回的型号为 deepseek-flash。服务端别名可能变化，无法从响应核对底层权重版本 |
| 授权 | 按提供方账户协议和平台计费执行。工程不含模型权重，不分发在线模型许可。无本地权重安装目录、下载链接或训练仓库 |
| 配置 | 可选环境变量 DEEPSEEK_API_KEY，Windows 可使用「设置DeepSeek.cmd」在当前用户受保护存储中配置。不要把值写入源码、命令记录、截图、镜像或共享目录 |
| 启用 | 限本机、独立空数据目录、SAIG_ACCEPTANCE=1，载入 samples 中的内置场馆后手动勾选。只传固定提示和与 brief.py 中两条非敏感简报完全相同的原文。修改后的文字和上传项目均被服务端拒绝走模型 |
| 降级 | 无密钥、超时、连接异常、响应缺字段或数量和原文不一致时显示警告，返回本地结果，可人工修订。正式业务不依赖该服务 |

安装配置仅在部署负责人授权后进行。本轮正式版复测禁用在线请求，模型异常由测试替身注入。

## 地理信息

venue.js 用 WGS84 坐标和 Web Mercator 投影，内置少量公开地标概位，支持浏览器本地读取有使用权的 GeoJSON 和 OpenStreetMap XML。地标是人工整理的地理参考点，不代表具有测绘精度的地址库。未配置第三方底图、瓦片或地理编码 API。设备定位只在用户点击后调用浏览器 Geolocation，由设备或浏览器管理授权。程序只在内存中取两位小数移动视图，不在设备位置画点、存轨迹或上传定位读数。浏览器自身的定位服务和系统授权遵循设备设置。

[GeoJSON RFC 7946](https://www.rfc-editor.org/rfc/rfc7946) 规定地理数据使用经度在前。导入 OpenStreetMap 数据须保留 [© OpenStreetMap contributors 与 ODbL](https://www.openstreetmap.org/copyright) 署名及相应许可。工程不附带整城地图数据。

## 运行依赖

- [Python 3.12](https://www.python.org/downloads/) 使用标准库 SQLite、HTTP、decimal 和 ZIP，适用 [PSF 许可](https://docs.python.org/3/license.html)。
- [NumPy 2.3.5](https://pypi.org/project/numpy/2.3.5/) 使用 BSD-3-Clause，二进制包所附第三方库按包内许可。
- [Pillow 13.0.0](https://pypi.org/project/pillow/13.0.0/) 使用 [HPND 类许可](https://pillow.readthedocs.io/en/stable/about.html#license)。
- Windows 默认使用系统自带微软雅黑。Linux 使用 [Noto Sans CJK](https://github.com/notofonts/noto-cjk) 的系统字体包，适用 SIL Open Font License 1.1。版本由发行版提供，可用 dpkg-query 查询。未将 Windows 字体复制进工程。
- 复测可选 Node.js 24、[Playwright](https://playwright.dev/) 和 Edge。运行服务不需要 Node。验收照片许可见 samples/来源.md，正式镜像不含样例照片。

