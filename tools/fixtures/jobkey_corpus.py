import json, sys
sys.path.insert(0, sys.argv[1])
import job_key as jk
LI="https://www.linkedin.com/jobs/view/1234567890"
companies=["Acme Corp","Tata Consultancy Services Pvt. Ltd.","Zoho Corporation","Infosys Ltd","Wipro Limited","HCL Technologies","Larsen & Toubro","Mahindra & Mahindra Ltd.","Reliance Jio Infocomm","Freshworks Inc.","Ørsted A/S","Mærsk","Novo Nordisk A/S","Søren & Co.","Ærø Færgerne","Straße GmbH","Müller & Söhne","Bayerische Motoren Werke AG","Zürich Versicherung","Kılıç Yazılım A.Ş.","İstanbul Teknoloji","Şişecam","Łódź Software","Þór ehf.","Đặng Corp","Crème Brûlée SARL","Société Générale","Nestlé S.A.","Ångström Labs","腾讯","阿里巴巴","ソニー株式会社","ガンホー","ガンホー","삼성전자","시큐리온","Яндекс","Сбер AI","Яндекс AI","ООО Чен","Код Безопасности","КОМПАНИЯ","компания","شركة أرامكو","Ελληνική Εταιρεία","ΣΙΣΥΦΟΣ","Straße","STRASSE","ﬁnance co","Ｆｕｌｌｗｉｄｔｈ Ｃｏｒｐ","Café ☕ Co","🚀 Rocket Labs","🚀","...","---","()","   ","",None," Acme ","\tAcme\n","\x1cAcme\x85","C++ Shop","C# House",".NET Foundation","AT&T","Procter & Gamble Co.","Johnson & Johnson / Janssen","Ops Consulting, LLC","Deloitte","A"*45,"International Business Machines Corporation Worldwide Holdings","Company-With-----Dashes----------------------------------End","x"*39+"-y","Ꭰ Cherokee Ꮳ","ꭰꮳ","ǅungla Ltd","ǿresund","Ǿresund","ª Ordinal","ʰ modifier","K Kelvin","Tangut 𗀀","Osmanya 𐒠","१२३ Labs","Ħal Far","ŋ Corp","ĸ Co","İ","ı","ß","ẞ","Σίσυφος","ΌΣΟΣ","Mixed Яндекс Tech","1С Бухгалтерия","Programmist 1С"]
titles=["SOC Analyst (L2)","Sr. Business Analyst - Chennai (Remote)","Senior Software Engineer","C++ Developer","C# Developer","C Developer",".NET Developer","ASP.NET Core Engineer","Node.js / React Developer","Full-Stack Engineer (MERN)","Penetration Tester / Red Teamer","Junior Cybersecurity Analyst (OT/IoT)","Cyber Intelligence Center Security Analyst with an unusually long title","Cyber Intelligence Center Security Analyst with trailing text A","Cyber Intelligence Center Security Analyst with trailing text B","Principal Staff Software Development Engineer in Test, Platform Reliability & Observability","A"*60,"A"*61,"x"*59+"-yz","Søfarende","Ingénieur ﬁnance","Ingeniør","Entwickler für Straßenbau","Yazılım Mühendisi","Développeur Full-Stack","Programador Señor","安卓开发工程师","ソフトウェアエンジニア","안드로이드 앱(악성코드) 분석가 채용","Программист 1С","Аналитик 1С","Инженер","инженер","Инженер-механик","Инженер 1 категории","Python-разработчик","Python-аналитик","مهندس برمجيات","Μηχανικός Λογισμικού","🚀 Growth Hacker 🚀","🚀","Data Scientist 📊","!!!","—","","   ",None,"Lead (Ⅳ) Engineer","Engineer Ⅱ","H₂O Chemist","Engineer²","½ Time Analyst","Ｆｕｌｌｗｉｄｔｈ Ｄｅｖ","DevOps/SRE – Bengaluru","Product Manager | Hyderabad, India","Sr. QA Engineer – Pune (Hybrid)","Associate Consultant (Fresher) - Noida","Business Analyst@Mumbai","Tester #1","Role++","100% Remote Engineer","Engineer​with​ZWSP","Tab\tSeparated\nTitle","Ꭰ Cherokee Role"]
urls=["",LI,"https://kr.linkedin.com/jobs/view/x-4461771225","https://www.naukri.com/job-listings-sr-business-analyst-tcs-chennai-5-to-8-years-120324500123","https://freehire.me/jobs/inzhener-ooo-chen-hlk3qjfg","https://freehire.me/jobs/inzhener-mup-g-khabarovska-tep","https://example.com/jobs/abc-xyz","https://example.com/jobs/12345","https://example.com/jobs/123456","https://example.com/jobs/١٢٣٤٥٦٧","https://example.com/jobs/１２３４５６","https://example.com/j/12-345678-9999999","https://boards.greenhouse.io/acme/jobs/4012345007?gh_jid=4012345007","https://jobs.lever.co/acme/5f1e2d3c-aaaa-bbbb-cccc-1234567890ab","https://example.com/Ünïcödé/путь",None,"https://example.com/jobs/𝟏𝟐𝟑𝟒𝟓𝟔𝟕"]
cases=[]; seen=set()
def add(c,t,u):
    k=(c,t,u)
    if k in seen: return
    seen.add(k)
    cases.append({"company":c,"title":t,"url":u,"key":jk.make_key(c,t,u) if u is not None else jk.make_key(c,t)})
# every company with a plain title, and with a lossy title + LI url
for c in companies:
    add(c,"Software Engineer","")
    add(c,"Инженер",LI)
for t in titles:
    add("Acme",t,"")
    add("Acme",t,LI)
    add("Zoho Corporation",t,"https://freehire.me/jobs/inzhener-ooo-chen-hlk3qjfg")
for u in urls:
    for t in ["Инженер","","Python-разработчик","安卓开发工程师",None,"Software Engineer"]:
        add("ООО Чен",t,u)
        add("",t,u)
# companies x a few titles x a few urls
for i,c in enumerate(companies):
    add(c,titles[i%len(titles)],urls[i%len(urls)])
    add(c,titles[(i*7)%len(titles)],urls[(i*3)%len(urls)])
slugs=sorted({x for x in companies+titles+urls+["Acme Corp","Ops Consulting, LLC","시큐리온","Код Безопасности","Ærø","Århus","Århus","é","Kılıç","ǿ","Ǿ"]+["x%sy"%k for k in jk._LATIN_FOLD] if x is not None})
out={"generatedBy":"python3 "+sys.version.split()[0]+" unicodedata "+__import__('unicodedata').unidata_version+" (upstream tools/job_key.py)","makeKey":[{k:v for k,v in c.items() if v is not None or k!="url"} for c in cases],"slugify":[{"text":s,"slug":jk.slugify(s)} for s in slugs],
 "keys":[{"key":k,"canonical":jk.is_canonical(k),"legacy":jk.is_legacy_shape(k)} for k in ["acme_soc","a_b_c","a__b","_a_b","a_b\n","a_b\n\n","A_b","a-_b","-a_b","a_-b","a_b_","a","","a_b_c\n","deloitte_x-(y/z)","x_y_z_w","a_","_b"]]}
# drop url key when None (use default)
json.dump(out,open(sys.argv[2],"w"),ensure_ascii=False,indent=1)
print(len(cases),len(out["slugify"]))
