# 在自己的电脑上运行 BuildingScore

## 双击启动

1. 在 [0.9.16 下载页](https://github.com/furong1229/BuildingScore/releases/tag/v0.9.16) 选择 Windows x64 或 Apple 芯片 Mac 的启动包，完整解压。
2. Mac 双击 `Start-BuildingScore.command`。Windows 双击 `Start-BuildingScore.cmd`。启动时保留终端窗口。
3. 第一次打开需要联网。出现安装提示时按回车，程序下载依赖与模型，完成后会在默认浏览器中打开 BuildingScore。也可以输入 N 先体验曲库。
4. 点击「上传建筑照片」，选择主体清楚的 JPG、PNG 或 WebP。等画面显示演奏构件后，点击播放。「播放位置」可展开构件分谱。
5. 之后双击同一启动文件即可复用已安装的环境和模型。结束时关闭启动窗口，或在窗口中按 Ctrl+C。

| 平台 | 系统与硬件 | 第一次下载 | 识别方式 |
| --- | --- | --- | --- |
| Mac | Apple 芯片，建议 macOS 14 或更新版本 | 模型约 0.85 GB，另有 Python 和依赖 | Grounding DINO 定位构件，SAM 2.1 分割，使用 CPU |
| Windows | Windows 10/11 x64，Intel 或 AMD 64 位处理器 | 模型约 0.85 GB，另有 Python 和依赖 | Grounding DINO 定位构件，SAM 2.1 分割，使用 CPU |

建议有 16 GB 内存和 6 GB 可用磁盘空间。识别耗时随电脑性能和照片变化。如果 Windows 提示缺少运行库，安装后重试。[Microsoft Visual C++ x64 运行库](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist)

0.9.16 的两个默认启动器使用同一套模型权重、识别参数、配器选择与谱面生成逻辑。层叠屋面与楼梯的位置可以引导局部细查，新增的檐下、入口和台基候选沿各自实际轮廓演奏。已安装 0.9.15 的用户可复用模型。初次从 Mac 的 SAM 3 版使用统一识别时，按提示安装约 0.85 GB 的通用模型。

在 Apple 芯片 Mac 上双击 `Start-BuildingScore-SAM3.command`，可单独使用之前的 SAM 3 精细识别。安装过旧 Mac 版可复用其 SAM 3 模型。跨平台复测使用两个系统的默认启动器。

各平台的安装文件存放在用户目录。Mac 为 `~/Library/Application Support/BuildingScore`，Windows 为 `%LOCALAPPDATA%\BuildingScore`。首次安装中断后可再次双击。模型准备好后，上传和生成在使用者的电脑上运行，可以断网。在线分享会在用户点击发布后上传视频。

## 常见问题

- **没有打开浏览器**。启动窗口里有本地网址，复制到浏览器打开，保持窗口运行。
- **只能播放曲库**。如果首次选择跳过安装，关闭启动窗口再双击，按回车完成模型安装。
- **显示识别模型还在下载**。首次安装需要访问 GitHub、PyPI、Hugging Face，Windows 还会访问 PyTorch 下载站。校园网络限制下载时可换到能访问这些站点的网络，再次启动。
- **系统第一次要求确认**。确认 ZIP 来自本项目的 GitHub 版本页。若 macOS 阻止打开，在「系统设置 → 隐私与安全性」查看这次打开的提示。机构设备若限制运行脚本，可使用有声演奏或离线演示。
- **构件有误检**。在专业版修正轮廓，或用英文构件名重新分割。两个启动包的手动分割阈值均默认为 0.25。单张照片支持 20 MB、2500 万像素以内的静态照片。
- **对比两台电脑的生成结果**。两端都使用 0.9.16 的默认启动器和同一个原始照片文件。保留默认配器和默认谱面设置。裁剪或重新拍摄会改变模型看到的构件。

## 从源码运行

只播放曲库时，在仓库根目录执行 `python3 BuildingScore_v03/server.py --port 8765`，打开 [本地页面](http://127.0.0.1:8765/?mode=listen)。Windows 可用 `py -3`。使用源码中的双击启动文件时，请先安装 [uv](https://docs.astral.sh/uv/getting-started/installation/) 或使用含 uv 的版本下载包。

模型文件由启动器从各模型仓库获取。开发测试可设置 `BUILDINGSCORE_DATA_DIR` 指定缓存目录。Apple 芯片 Mac 可用 `./Start-BuildingScore.command --backend mlx` 单独启动 SAM 3，用于研究对照。可用 `MEDMLX_ASSET_CACHE` 指向已有模型目录，目录内的权重路径应为 `sam3/mlx-community--sam3-image/model.safetensors`。[模型来源与许可](../LICENSES.md)
