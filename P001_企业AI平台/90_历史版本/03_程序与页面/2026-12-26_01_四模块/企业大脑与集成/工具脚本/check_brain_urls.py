import pathlib, re
d = pathlib.Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\00-基线\site\brain")
urls = set()
for p in d.rglob("*.js"):
    s = p.read_text(encoding="utf-8")
    for m in re.finditer(r"""fetch\(\s*['"`]([^'"`]+)""", s):
        urls.add((p.name, m.group(1)[:120]))
for u in sorted(urls):
    print(u)
print("--- API_PREFIX / DO_API / BO_API ---")
for p in d.rglob("*.js"):
    s = p.read_text(encoding="utf-8")
    for m in re.finditer(r"(?:API_PREFIX|DO_API|BO_API)\s*=\s*[^;\n]{1,100}", s):
        print(p.name, m.group(0))
