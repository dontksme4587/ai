"""单页识别进程，通过标准输入读取内存图片，不读写原件路径。"""
import asyncio
import sys
import json

async def recognize(language,raw):
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.globalization import Language
    from winrt.windows.graphics.imaging import BitmapDecoder
    from winrt.windows.storage.streams import InMemoryRandomAccessStream, DataWriter
    engine=OcrEngine.try_create_from_language(Language(language))
    if engine is None:
        raise SystemExit(3)
    with InMemoryRandomAccessStream() as stream:
        with DataWriter(stream) as writer:
            writer.write_bytes(raw)
            await writer.store_async()
            writer.detach_stream()
        stream.seek(0)
        decoder=await BitmapDecoder.create_async(stream)
        with await decoder.get_software_bitmap_async() as bitmap:
            result=await engine.recognize_async(bitmap)
            lines=[]
            for line in result.lines:
                boxes=[w.bounding_rect for w in line.words]
                if not boxes:continue
                left=min(box.x for box in boxes)
                top=min(box.y for box in boxes)
                bottom=max(box.y+box.height for box in boxes)
                lines.append((left,top,bottom,line.text))
            # 按文字框在垂直方向的交集重组同行，避免表格整列串读。
            groups=[]
            for left,top,bottom,text in sorted(lines,key=lambda x:x[1]):
                middle=(top+bottom)/2
                if groups and groups[-1][0]<=middle<=groups[-1][1]:
                    groups[-1][2].append((left,text))
                else:
                    groups.append((top,bottom,[(left,text)]))
            return json.dumps([' ｜ '.join(s for _,s in sorted(group)) for _,_,group in groups],ensure_ascii=False)


if __name__=='__main__':
    text=asyncio.run(recognize(sys.argv[1],sys.stdin.buffer.read()))
    sys.stdout.buffer.write(text.encode())
