# 用自己的建筑照片生成演奏

先在仓库根目录运行 `python3 BuildingScore_v03/server.py --port 8765`，访问[本地曲库](http://127.0.0.1:8765/?mode=listen&sample=temple)。无需依赖包即可播放预存作品。以下步骤只用于新照片自动分割。

## Apple Silicon 上的本地识别

项目实测使用 Apple M5、32 GB 内存、Python 3.13.18 与 sam3-mlx 0.4.2。其他硬件配置尚未在此版本验证。

1. 阅读 [SAM 3 官方说明](https://github.com/facebookresearch/sam3) 与 [MLX 适配器](https://github.com/MedMLX/sam3-mlx) 的授权和使用要求。获得相应访问权限后，准备兼容的 [MLX 图像模型](https://huggingface.co/mlx-community/sam3-image)。
2. 将约 3.2 GiB 的 `model.safetensors` 放到仓库根目录下的 `.cache/models/sam3/mlx-community--sam3-image/model.safetensors`。已有缓存时也可设置 `MEDMLX_ASSET_CACHE` 指向包含 sam3 文件夹的模型目录。
3. 先停止占用 8765 端口的旧服务，在仓库根目录运行下列命令。

```sh
python3.13 -m venv .venv-mlx
.venv-mlx/bin/python -m pip install -r requirements.txt
.venv-mlx/bin/python BuildingScore_v03/server.py --port 8765
```

4. 确认[服务状态](http://127.0.0.1:8765/api/health)中的 `modelReady` 为 `true`。选择主体清晰的 JPG、PNG 或 WebP 建筑实景照片。单张上限为 20 MB 和 2500 万像素。
5. 点击播放。若构件有缺失或误检，可在专业版删除、重画，或用指定提示词重新识别。

## 常见问题

**网页能播曲库，上传后没有识别结果。** 曲库包含预存构件谱。检查启动服务时使用的 Python 环境、权重路径与模型授权。服务按顺序处理照片，有正在运行的任务时请等待。

**上传的照片和曲库照片相同，构件却不同。** 曲库包含经过人工选择或修正的构件。上传时使用当前推理结果，可能沿用同图的配器建议。

**离线演示能否自动分析新照片？** 单文件内置六份乐谱，支持手工编辑。自动分析需要启动上述本地服务。

**照片存放在哪里？** 本地识别在本机处理图片，结果缓存在 `.cache/segmentation`。使用线上站点时照片经网络提交给分析服务。点击「录制并发布」会发送视频以生成分享链接。请勿使用含敏感信息的影像。
