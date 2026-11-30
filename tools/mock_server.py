"""Testserver mit Beispieldaten für die Weboberfläche (Screenshots, Übersetzungsprüfung).
Aufruf: python3 tools/mock_server.py <web-ordner> [de|en] [port]"""
import json, os, time, math, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
WEB = sys.argv[1]
LANG = sys.argv[2] if len(sys.argv) > 2 else "auto"
now = time.time()
def guest(t, vmid, name, st, **kw):
    g = dict(key=f"{t}/{vmid}", type=t, vmid=vmid, node="pve", name=name, status=st, template=False, cpu=0.12 if st=="running" else 0,
             maxcpu=4, mem=3.2e9 if st=="running" else 0, maxmem=8*2**30, disk=0, maxdisk=64*2**30, uptime=93600 if st=="running" else 0,
             tags=[], lock=None, hastate=None, rates={"netin":12000,"netout":3400,"diskread":0,"diskwrite":52000}, ips=["192.168.0.%d"%(vmid%250)] if st=="running" else [], is_ha=False, qmpstatus=None)
    g.update(kw); return g
OV = {"error": None, "updated": now, "version": "8.4.1", "configured": True, "host": "192.168.0.10", "user": "root@pam", "auth": "password",
  "cluster": None, "nodes": [{"name":"pve","status":"online","cpu":0.18,"maxcpu":12,"mem":21e9,"maxmem":64*2**30,"disk":30e9,"maxdisk":100e9,"uptime":1209600,
  "loadavg":[0.82,0.7,0.6],"pveversion":"pve-manager/8.4.1/2a5fa54a8503f96d","kversion":"Linux 6.8.12-9-pve #1 SMP","cpumodel":"Intel(R) Core(TM) i5-12500","cpus":12,"updates":7,"rootfs":{"used":30e9,"total":100e9}}],
  "storages":[{"key":"pve/local","node":"pve","storage":"local","status":"available","type":"dir","content":["iso","vztmpl","backup"],"shared":False,"disk":40e9,"maxdisk":100e9},
              {"key":"pve/local-lvm","node":"pve","storage":"local-lvm","status":"available","type":"lvmthin","content":["images","rootdir"],"shared":False,"disk":310e9,"maxdisk":800e9}],
  "guests":[guest("qemu",100,"homeassistant","running",is_ha=True,tags=["ha"]), guest("qemu",101,"win11","running",tags=["windows"],ports={"rdp":True},remote={"rdp":True,"default":"rdp"}), guest("qemu",102,"zimaos","stopped"),
            guest("lxc",200,"pihole","running",maxcpu=1,maxmem=512*2**20,mem=120*2**20,disk=1.2e9,maxdisk=4*2**30,tags=["dns"]), guest("qemu",103,"ubuntu-test","running",tags=["test"],ports={"ssh":True,"vnc":True}),
            dict(guest("qemu",9000,"debian-template","stopped"),template=True)],
  "external":[{"id":"a1","key":"ext:a1","name":"Büro-PC","host":"192.168.0.50","mac":"AA:BB:CC:DD:EE:FF","kind":"pc","online":False,"ports":{},"remote":{"rdp":True,"vnc":False,"ssh":False}},
              {"id":"b2","key":"ext:b2","name":"Synology","host":"192.168.0.20","mac":"","kind":"nas","online":True,"since":0,"ports":{"ssh":True},"remote":{"rdp":False,"vnc":False,"ssh":True},"notes":"DS920+"}],
  "ha_vmid":100,"ha_detect":"MAC-Adresse","mqtt":{"connected":True,"error":None,"entities":143},"scripts":{"updated":now,"count":3,"running":False,"error":None},
  "app_version":"0.5.4","hw":{"pve":{"cpu_temp":52.0}},"ct_updates":{"200":12},"idle":{"103":{"enabled":True,"hours":2}},"language":LANG,"consoles":0,"hidden_entities":[],"entity_actions":True}
CFG = {"101": {"name":"win11","ostype":"win11","cores":4,"sockets":1,"cpu":"host","memory":8192,"bios":"ovmf","machine":"pc-q35-9.0","scsihw":"virtio-scsi-single",
  "scsi0":"local-lvm:vm-101-disk-1,iothread=1,size=64G,ssd=1,discard=on","efidisk0":"local-lvm:vm-101-disk-0,efitype=4m,pre-enrolled-keys=1,size=4M",
  "tpmstate0":"local-lvm:vm-101-disk-2,size=4M,version=v2.0","ide2":"local:iso/Win11_24H2_German_x64.iso,media=cdrom,size=5.4G","ide3":"local:iso/virtio-win.iso,media=cdrom",
  "net0":"virtio=BC:24:11:AA:BB:CC,bridge=vmbr0,firewall=1","usb0":"host=046d:c52b,usb3=1","boot":"order=scsi0;ide2;net0","agent":"1","onboot":1,"description":"Test-Windows","digest":"x","unused0":"local-lvm:vm-101-disk-3"}}
def detail(q):
    g = next(x for x in OV["guests"] if x["vmid"]==int(q["vmid"][0]))
    d = dict(g); d.update(config=CFG.get(q["vmid"][0], {"name":g["name"],"hostname":g["name"],"cores":1,"memory":512,"swap":512,"rootfs":"local-lvm:vm-200-disk-0,size=4G","net0":"name=eth0,bridge=vmbr0,ip=dhcp,hwaddr=BC:24:11:00:00:01","features":"nesting=1","unprivileged":1,"ostype":"debian","arch":"amd64"}),
      pending=[{"key":"memory","value":8192,"pending":12288}], current={}, snapshots=[{"name":"vor_update","snaptime":now-86400,"description":"Vor dem Update","vmstate":0}], is_ha=g["is_ha"])
    return d
def rrd(q):
    return [{"time":now-3600+i*60,"cpu":0.1+0.08*math.sin(i/5),"mem":3e9+2e8*math.sin(i/7),"maxmem":8*2**30,"netin":10000+5000*math.sin(i/3),"netout":3000+1000*math.cos(i/4),"diskread":2000*abs(math.sin(i/9)),"diskwrite":40000*abs(math.cos(i/6))} for i in range(60)]
SCR = {"status": OV["scripts"], "items":[{"path":"ct/homeassistant.sh","name":"Home Assistant","slug":"homeassistant","kind":"ct","kind_label":"Container (LXC)","tags":["automation","smarthome","docker"],"cpu":"2","ram":"2048","disk":"16","os":"debian","version":"13","unprivileged":"1","source":"https://www.home-assistant.io/"},
  {"path":"ct/pihole.sh","name":"Pi-hole","slug":"pihole","kind":"ct","kind_label":"Container (LXC)","tags":["adblock"],"cpu":"1","ram":"512","disk":"2","os":"debian","version":"13","unprivileged":"1"},
  {"path":"vm/haos-vm.sh","name":"Home Assistant OS VM","slug":"haos-vm","kind":"vm","kind_label":"Virtuelle Maschine"}]}
class H(SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=WEB, **k)
    def log_message(s,*a): pass
    def j(s,d,c=200):
        b=json.dumps(d).encode(); s.send_response(c); s.send_header("Content-Type","application/json"); s.send_header("Content-Length",str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s):
        u=urlparse(s.path); q=parse_qs(u.query); p=u.path
        if p.startswith("/api/"):
            p=p[5:]
            m={"overview":lambda:OV,"guest":lambda:detail(q),"guest/rrd":lambda:rrd(q),"scripts":lambda:SCR,"nextid":lambda:{"vmid":104},
               "node/info":lambda:{"node":"pve","storages":[{"storage":"local","content":"iso,vztmpl,backup","avail":60e9,"active":1},{"storage":"local-lvm","content":"images,rootdir","avail":490e9,"active":1}],"bridges":[{"iface":"vmbr0","type":"bridge"}]},
               "node/isos":lambda:[{"volid":"local:iso/Win11_24H2_German_x64.iso","size":5.4e9},{"volid":"local:iso/virtio-win.iso","size":7e8},{"volid":"local:iso/ubuntu-24.04.3-live-server-amd64.iso","size":3e9}],
               "tasks":lambda:[{"upid":"UPID:pve:1:2:3:qmstart:101:root@pam:","node":"pve","type":"qmstart","id":"101","user":"root@pam","starttime":now-120,"endtime":now-118,"status":"OK"},{"upid":"UPID:pve:1:2:4:vzdump:200:root@pam:","node":"pve","type":"vzdump","id":"200","user":"root@pam","starttime":now-60,"status":None}],
               "hardware":lambda:{"nodes":{"pve":{"cpu_temp":52.0,"sensors":{"coretemp Package id 0":52.0,"nvme Composite":41.9},"disks":[{"devpath":"/dev/nvme0n1","model":"Samsung SSD 980 PRO 1TB","serial":"S5GX","size":1e12,"type":"nvme","health":"PASSED","wearout":97,"used":"LVM","temp":42},{"devpath":"/dev/sda","model":"WDC WD100EFAX","serial":"2YJ7","size":1e13,"type":"hdd","health":"FAILED","wearout":"N/A","used":"","temp":58}],"zfs":[{"name":"tank","health":"ONLINE","alloc":2e12,"free":6e12,"frag":3}]}},"ct_updates":{"200":12},"ct_checked":0,"ssh_possible":True,"busy":False},
               "backups/overview":lambda:{"checked":0,"guests":[{"vmid":100,"name":"homeassistant","type":"qemu","node":"pve","last":0,"size":0,"storage":None,"count":0,"age_days":None},{"vmid":101,"name":"win11","type":"qemu","node":"pve","last":1795900000,"size":2.1e10,"storage":"local","count":3,"age_days":0.7},{"vmid":200,"name":"pihole","type":"lxc","node":"pve","last":1795000000,"size":4e8,"storage":"local","count":5,"age_days":11.2}]},
               "backups/jobs":lambda:[{"id":"backup-1","schedule":"mon,wed 02:30","storage":"local","mode":"snapshot","compress":"zstd","all":1,"enabled":1,"prune-backups":"keep-last=7","comment":"Nacht"}],
               "idle":lambda:{"enabled":True,"hours":2,"cpu":5,"net":50,"action":"shutdown","idle_since":None,"idle_for":0},
               "notifications":lambda:{"history":[{"time":1795960000,"kind":"crash","title":"ubuntu-test wurde unerwartet beendet","message":"VM 103 auf pve ist nicht mehr gestartet."}]},
               "diagnostics":lambda:{"text":"Proxmox Manager 0.6.0 (x86_64)\nProxmox VE: 8.4.1"},
               "setup/info":lambda:{"configured":True,"host":"192.168.0.10","port":8006,"auth_method":"password","username":"root@pam","token_id":"","extra_hosts":[],"has_password":True,"has_token":False,"supervisor":True,"secrets_available":True,"job":{"state":"idle"}},
               "remote":lambda:{"rdp":True,"username":"ingo","has_password":True,"ips":["192.168.0.101"],"ports":{"rdp":True}},
               "guest/backups":lambda:[{"volid":"local:backup/vzdump-qemu-101-2026_11_28.vma.zst","ctime":now-86400,"size":21e9,"storage":"local","notes":"win11"}]}
            if p in m: return s.j(m[p]())
            return s.j({"error":"nope"},404)
        if p=="/": s.path="/index.html"
        return super().do_GET()
    def do_POST(s):
        if s.path.endswith("setup/test"):
            return s.j({"ok":True,"host":"192.168.0.10","port":8006,"version":"8.4.1","user":"root@pam","nodes":[{"name":"pve","status":"online"}],"warnings":[],"fingerprint":"AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89","fingerprint_known":True})
        s.j({"ok":True})
ThreadingHTTPServer(("127.0.0.1",int(sys.argv[3]) if len(sys.argv)>3 else 8099),H).serve_forever()
