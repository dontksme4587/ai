import pathlib, re
d = pathlib.Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\运行副本" if False else r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成\运行副本\site\brain")
for p in sorted(d.rglob("*")):
    if p.is_file() and p.suffix.lower() in (".html", ".js", ".css"):
        s = p.read_text(encoding="utf-8", errors="ignore")
        for pat in [r"18610", r"1844\d", r"1846\d", r"18600", r"18601", r"https?://[^'\"\s<>]{4,60}"]:
            for m in re.finditer(pat, s):
                print(p.relative_to(d).as_posix(), "|", pat, "|", s[max(0, m.start() - 60):m.end() + 80].replace("\n", " "))
