"""Render original feature diagrams (not UI screenshots) with Pillow.

Development-only dependency: Pillow. Pass --font for a CJK font on other systems.
"""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--font", default="/System/Library/Fonts/Supplemental/Arial Unicode.ttf")
parser.add_argument("--latin-font", default="/System/Library/Fonts/Supplemental/Arial Bold.ttf")
args = parser.parse_args()
OUT = Path(__file__).resolve().parents[1] / "assets"
OUT.mkdir(exist_ok=True)

BG = "#F5F7FC"
INK = "#182943"
MUTED = "#52647C"
BLUE = "#3269C6"
PALE = "#E7EEFC"
LINE = "#D7E0ED"
GREEN = "#24735B"
WHITE = "#FFFFFF"
WIDTH, HEIGHT = 1600, 1000


def font(size, latin=False):
    return ImageFont.truetype(args.latin_font if latin else args.font, size)


def text(draw, xy, value, size=30, color=INK, latin=False):
    draw.text(xy, value, font=font(size, latin), fill=color, anchor="lt")


def center(draw, xy, value, size=30, color=INK, latin=False):
    draw.text(xy, value, font=font(size, latin), fill=color, anchor="mm")


def card(draw, bounds, fill=WHITE, outline=LINE, radius=26):
    draw.rounded_rectangle(bounds, radius, fill=fill, outline=outline, width=2)


def arrow(draw, start, end, color=BLUE, width=4):
    x, y = end
    draw.line([start, end], fill=color, width=width)
    draw.line([(x - 12, y - 9), (x, y), (x - 12, y + 9)], fill=color, width=width)


def number(draw, x, y, value):
    draw.ellipse((x, y, x + 52, y + 52), fill=BLUE)
    center(draw, (x + 26, y + 26), str(value), 26, WHITE, latin=True)


def base(index, kicker, title, subtitle):
    image = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, WIDTH, 12), fill=BLUE)
    text(draw, (80, 57), "FLEEY / DSH MACHINE MANAGER", 23, BLUE, latin=True)
    text(draw, (80, 112), title, 64)
    text(draw, (82, 209), subtitle, 29, MUTED)
    text(draw, (1210, 65), f"{index:02d} / {kicker}", 20, MUTED, latin=True)
    draw.line((80, 906, 1520, 906), fill=LINE, width=2)
    text(draw, (80, 934), "功能示意图 · 非界面截图", 21, MUTED)
    text(draw, (870, 937), "FEATURE DIAGRAM / NOT A SCREENSHOT", 20, MUTED, latin=True)
    return image, draw


def server(draw, x, y, scale=1):
    for offset in (0, 105):
        bounds = (x, y + offset * scale, x + 250 * scale, y + (offset + 82) * scale)
        draw.rounded_rectangle(bounds, 18 * scale, fill=WHITE, outline=BLUE, width=5)
        draw.ellipse((x + 26 * scale, y + (offset + 30) * scale,
                      x + 48 * scale, y + (offset + 52) * scale), fill=BLUE)
        draw.line((x + 98 * scale, y + (offset + 41) * scale,
                   x + 211 * scale, y + (offset + 41) * scale), fill=BLUE, width=5)
    draw.line((x + 125 * scale, y + 82 * scale,
               x + 125 * scale, y + 105 * scale), fill=BLUE, width=5)


def overview():
    image, draw = base(1, "OVERVIEW", "DSH 机器管理", "通过侧栏入口，查看、新增和修改运行 DSH 的机器上的 SSH 配置。")
    card(draw, (80, 292, 630, 698), PALE, PALE)
    server(draw, 229, 340)
    center(draw, (355, 590), "一份 SSH 配置", 37)
    center(draw, (355, 646), "~/.ssh/config", 28, MUTED, latin=True)
    for y, n, title, detail in (
        (292, 1, "查看机器", "搜索 Host 别名，查看已有连接参数。"),
        (430, 2, "新增机器", "填写机器名称、地址与可选 SSH 参数。"),
        (568, 3, "修改配置", "保留其他 SSH 选项与注释，覆盖前备份。"),
    ):
        card(draw, (670, y, 1520, y + 126))
        number(draw, 698, y + 34, n)
        text(draw, (780, y + 23), title, 33)
        text(draw, (780, y + 78), detail, 25, MUTED)
    fields = ["机器名称", "IP / 主机名", "SSH 用户", "SSH 端口", "私钥路径", "跳板机"]
    for i, value in enumerate(fields):
        x = 80 + i * 244
        card(draw, (x, 743, x + 220, 813))
        center(draw, (x + 110, 778), value, 26)
    text(draw, (82, 850), "中英双语  /  面板与 Agent 工具共用保存服务", 27, MUTED)
    image.save(OUT / "overview.png", optimize=True)


def private_key():
    image, draw = base(2, "KEY PATH", "选择文件，只填入私钥路径", "支持的 DSH 桌面端可打开系统文件对话框；选择后仍需手动保存。")
    steps = [
        (80, "打开文件对话框", "点击「选择文件」", "请选择私钥，而非 .pub 公钥。"),
        (574, "填入完整路径", "路径写入当前草稿", "不读取或上传私钥文件内容。"),
        (1068, "保存机器", "确认后点击「保存机器」", "取消选择会保留原有路径。"),
    ]
    for i, (x, title, line1, line2) in enumerate(steps):
        card(draw, (x, 315, x + 452, 609))
        number(draw, x + 30, 343, i + 1)
        text(draw, (x + 30, 428), title, 36)
        text(draw, (x + 30, 504), line1, 26, BLUE)
        text(draw, (x + 30, 550), line2, 23, MUTED)
        if i < 2:
            arrow(draw, (x + 461, 462), (x + 485, 462), width=3)
    card(draw, (80, 654, 780, 853), PALE, PALE)
    text(draw, (112, 685), "macOS 隐藏目录", 31)
    text(draw, (112, 744), "按 Command + Shift + G", 27, BLUE)
    text(draw, (112, 794), "输入 ~/.ssh/，进入 SSH 文件夹。", 25, MUTED)
    card(draw, (812, 654, 1520, 853))
    text(draw, (844, 685), "也支持手动填写", 31)
    text(draw, (844, 744), "普通浏览器或缺少桌面路径接口时，", 25, MUTED)
    text(draw, (844, 794), "填写运行 DSH 的机器上的完整路径。", 25, MUTED)
    image.save(OUT / "private-key-path.png", optimize=True)


def saving():
    image, draw = base(3, "SAVE FLOW", "保存之前，检查修改并备份", "对有变化且可编辑的已有配置，通过初步检查后执行以下步骤。")
    steps = [
        (80, "写入临时文件", "新配置文件权限为 0600"),
        (449, "备份原配置", "原文备份写入同目录"),
        (818, "再次检查冲突", "替换前核对配置与修订"),
        (1187, "原子替换", "替换完成后返回保存结果"),
    ]
    for i, (x, title, detail) in enumerate(steps):
        card(draw, (x, 316, x + 333, 556))
        number(draw, x + 25, 343, i + 1)
        text(draw, (x + 25, 429), title, 32)
        text(draw, (x + 25, 499), detail, 22, MUTED)
        if i < 3:
            arrow(draw, (x + 340, 438), (x + 362, 438), width=3)
    card(draw, (80, 605, 779, 842), "#EAF3EF", "#D0E5D9")
    text(draw, (112, 637), "保留原有配置语义", 32, GREEN)
    text(draw, (112, 705), "保留其他 Host、注释和未管理的选项。", 26)
    text(draw, (112, 766), "无变化不写入；首次创建配置没有旧备份。", 24, MUTED)
    card(draw, (811, 605, 1520, 842))
    text(draw, (843, 637), "需要处理时，明确提示", 32)
    text(draw, (843, 705), "替换前检测到冲突，拒绝覆盖并保留草稿。", 24)
    text(draw, (843, 766), "Include / Match 等复杂配置受只读保护。", 24, MUTED)
    image.save(OUT / "save-flow.png", optimize=True)


def icon():
    image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    color = "#679EFE"
    for y in (43, 142):
        draw.rounded_rectangle((50, y, 206, y + 64), 18, outline=color, width=16)
        draw.ellipse((76, y + 24, 96, y + 44), fill=color)
        draw.line((128, y + 32, 171, y + 32), fill=color, width=14)
    draw.line((128, 110, 128, 138), fill=color, width=14)
    image.save(OUT / "icon-256.png", optimize=True)


overview()
private_key()
saving()
icon()
for path in sorted(OUT.glob("*.png")):
    print(f"{path.name}: {path.stat().st_size:,} bytes")
