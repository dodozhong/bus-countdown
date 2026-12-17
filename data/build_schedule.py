import subprocess, json, re
D='/mnt/user-data/uploads/ClaudeProject/TrackBusTime/loop_schedule/'
def txt(f,p): return subprocess.run(['pdftotext','-f',str(p),'-l',str(p),'-layout',D+f,'-'],capture_output=True,text=True).stdout
TOK=re.compile(r'^(-+|\(?\d{1,2}:\d{2}\)?|34[34]|443X?)$')
def toks(s): return [t for t in s.split() if TOK.match(t)]
def m12(t): h,m=map(int,t.split(':')); return (h%12)*60+m
def conv_trips(trips, first_pm=False):
    """trips: list of list of 12h strings/None in time order. PM state carries across trips (table is chronological)."""
    pm=first_pm; prev=None; out=[]
    for tr in trips:
        o=[]
        for t in tr:
            if t is None: o.append(None); continue
            v=m12(t)+(720 if pm else 0)
            if prev is not None and v<prev-60:  # crossed noon/midnight
                pm=not pm; v=m12(t)+(720 if pm else 0)
            if v>=1440: v-=1440
            prev=v if v>=(prev or 0)-60 else v
            o.append(f"{v//60:02d}:{v%60:02d}")
        out.append(o)
    return out
cl=lambda x: None if x.startswith('-') else x.strip('()')
routes={}
# ---------- 343
S343=['College Pl','Irving Ave / E Genesee St (Syracuse Stage)','E Genesee St / S Crouse Ave','E Genesee St / Westcott St','Westcott St / Euclid Ave','College Pl (return)']
sec=None; raw={'weekday':[],'saturday':[],'sunday':[]}
for line in txt('1-26-su343.pdf',2).splitlines():
    s=line.strip()
    if 'MONDAY' in s: sec='weekday'
    elif s.startswith('SATURDAY'): sec='saturday'
    elif s.startswith('SUNDAY'): sec='sunday'
    elif s.startswith('343 ') and sec:
        raw[sec].append([cl(x) for x in toks(s)[1:7]])
# fix known PDF typo: Sat/Sun 6:30 trip returns at 6:55, printed 5:55
for k in ('saturday','sunday'):
    for r in raw[k]:
        if r[0]=='6:30' and r[5]=='5:55': r[5]='6:55'
t343={k:conv_trips(v, first_pm=(k!='weekday')) for k,v in raw.items()}
routes['343']={'label':'343 SU–Westcott','stops':S343,
  'trips':{k:[{'route':'343','times':tr} for tr in v] for k,v in t343.items()},
  'board_at':{'school':0},'notes':'No service on New Year’s Day, Memorial Day, July 4th, Thanksgiving, Christmas (observed).'}
# ---------- 443
S_out=['College Pl','Archbold Gym','Henry St / Van Buren St','Irving Ave / University Pl','Syracuse Stage / CFAC','Center for Excellence','The Warehouse','La Casita Cultural Center']
S_in=['La Casita Cultural Center','The Warehouse','Center for Excellence','Syracuse Stage / CFAC','College Pl']
sec=None; L={'weekday':[],'weekend':[]}; R={'weekday':[],'weekend':[]}
for line in txt('su443.pdf',2).splitlines():
    s=line.strip()
    if 'MONDAY' in s: sec='weekday'; continue
    if 'SATURDAY' in s: sec='weekend'; continue
    if not sec or not s.startswith('344 '): continue
    tk=toks(s); left,rest=tk[:18],tk[18:]
    assert len(left)==18, s
    if left[10].startswith('443'):
        L[sec].append((left[10],[cl(x) for x in [left[9]]+left[11:18]]))
    if len(rest)>=6:
        R[sec].append((rest[0],[cl(x) for x in rest[1:6]]))
def mk(rows):
    tt=conv_trips([t for _,t in rows])
    return [{'route':r,'times':t} for (r,_),t in zip(rows,tt)]
out={k:mk(L[k]) for k in L}; inn={k:mk(R[k]) for k in R}
for tr in inn['weekday']:
    if tr['times'][1]=='18:40': tr['days']='monday_only'
for k in out:
    for tr in out[k]+inn[k]:
        if tr['route']=='443X': tr['note']='443X express: skips some stops'
routes['443_to_warehouse']={'label':'443 → Warehouse','stops':S_out,'trips':out,'board_at':{'school':0}}
routes['443_to_college']={'label':'443 → College Pl','stops':S_in,'trips':inn,'board_at':{'home':1}}
# ---------- Warehouse Loop
SL=['College Pl','BBB / Campus West','Syracuse Stage','Peck Hall (Fayette St)','Arrive Warehouse','Depart Warehouse','Peck Hall (Fayette St)','Syracuse Stage','Schine Student Center','BBB / Campus West','College Pl (return)']
trips=[]
for line in txt('Warehouse-AY-Schedule-Revised-9.17.26.pdf',1).splitlines():
    m=re.findall(r'(\d{1,2}):(\d{2}) (AM|PM)',line)
    if len(m)>=10:
        ts=[f"{int(h)%12+(12 if ap=='PM' else 0):02d}:{mi}" for h,mi,ap in m]
        ts=ts[:9]+[None]+ts[9:]   # BBB/Campus West return column is blank
        trips.append({'route':'Loop','times':ts})
routes['warehouse_loop']={'label':"Warehouse Loop ('Cuse Trolley)",'stops':SL,
  'trips':{'everyday':trips},'board_at':{'school':0,'home':5},'notes':'Runs every night 7:50 PM–3:05 AM; trips after midnight belong to the previous evening. SUID required.'}
data={'version':'2026-12-17','time_format':'HH:MM 24h local (America/New_York). null = bus does not stop / not listed.',
 'day_types':{'weekday':'Mon–Fri','weekend':'Sat+Sun (443)','saturday':'343 only','sunday':'343 only','everyday':'Warehouse Loop'},
 'routes':routes}
json.dump(data,open('schedule.json','w'),indent=1,ensure_ascii=False)
# ---- validation: every trip strictly increasing (allow midnight wrap for loop)
bad=0
for rk,r in routes.items():
    for dk,trs in r['trips'].items():
        for tr in trs:
            v=[int(t[:2])*60+int(t[3:]) for t in tr['times'] if t]
            v=[x+1440 if (rk=='warehouse_loop' and x<600) else x for x in v]
            if any(b<a for a,b in zip(v,v[1:])) or len(tr['times'])!=len(r['stops']): bad+=1; print('BAD',rk,dk,tr)
        print(rk,dk,len(trs),'first',trs[0]['times'],'last',trs[-1]['times'])
print('bad trips:',bad)
