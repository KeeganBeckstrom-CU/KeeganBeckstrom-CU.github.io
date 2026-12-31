/* Main Frame app list. One entry per app card (app/?a=<id>).
   url   = folder under MF_BASE, or a full https address for an app hosted somewhere else
   repo  = GitHub repo under KeeganBeckstrom-CU (for "Updated", "What's new" and update counts)
   path  = only count changes inside this folder of the repo (apps that share a repo)
   test  = test-build address, shown as an extra button
   stats = which live numbers to load (see app/index.html) */
window.MF_OWNER = "KeeganBeckstrom-CU";
window.MF_BASE = "https://keeganbeckstrom-cu.github.io/";
/* Fill in to turn on the "Report a problem" button (texts this number). Leave "" to hide it. */
window.MF_CONTACT_SMS = "";

window.MF_APPS = [
  { id:"home-base", group:"Front Office", name:"Home Base", sub:"Runs every app · unlock code", icon:"home-base.png",
    url:"home-base/", repo:"home-base", path:"app.js",
    about:"Keegan's front office: every app in one launcher, with notes, priorities, checkups, a schedule and reminders. Private: it opens with an unlock code, once per device." },

  { id:"basepaths", group:"BigDawgz", name:"Basepaths", sub:"BigDawgz 12U team app", icon:"basepaths.png",
    url:"bigdawgz-dugout/", repo:"bigdawgz-dugout", test:"bigdawgz-dugout-next/", stats:"basepaths",
    about:"The BigDawgz 12U team app. Players get drills, homework, the Arcade and the Film Room; parents follow the schedule; coaches run the calendar, assign work and review video. Sign in as Player, Coach or Parent." },

  { id:"cleary-hub", group:"Cleary University", name:"Cleary Baseball Hub", sub:"Every Cleary app and project in one place", icon:"cleary-hub.png",
    url:"cleary-hub/", repo:"cleary-hub",
    about:"The main page for all things Cleary baseball: player apps, scouting tools and the shared project list for Beck and Marty." },
  { id:"pdps", group:"Cleary University", name:"Cleary Pitching PDPs", sub:"Player development plans", icon:"pdps.png",
    url:"Cleary-PDP-s/", repo:"Cleary-PDP-s",
    about:"Player development plans for the Cleary pitching staff." },
  { id:"pitching-lab", group:"Cleary University", name:"Cleary Pitching Lab", sub:"2026 staff reports · compare · dugout cards", icon:"pitching-lab.png",
    url:"cleary-pitching-lab/", repo:"cleary-pitching-lab", stats:"pitchinglab",
    about:"2026 Cleary staff reports for every arm, a sortable compare board with head-to-head, lost production, 2027 projections, opponent scouting and printable dugout cards. There's a Hitting Lab too (switch at the top). Built from Synergy exports and the official clearycougars.com lines." },
  { id:"lifting", group:"Cleary University", name:"CU Lifting", sub:"2026–27 lifting program · new design", icon:"lifting.png",
    url:"cleary-lifting/", repo:"cleary-lifting",
    about:"The Cleary Baseball 2026–27 lifting program for players." },
  { id:"whac", group:"Cleary University", name:"WHAC Baseball 2027", sub:"Conference preview & recruiting", icon:"whac.png",
    url:"whac-baseball-2027/", repo:"whac-baseball-2027",
    about:"A 2027 WHAC conference preview and recruiting board." },
  { id:"juco-hub", group:"Cleary University", name:"JUCO Home Base", sub:"2027 JUCO recruiting board · coach login", icon:"juco-hub.png",
    url:"cleary-juco-hub/", repo:"cleary-juco-hub",
    about:"The 2027 JUCO recruiting board for Cleary coaches: who to work next, program grades, trips, road mode and roster needs. Sign in with a Cleary PDP coach login; nothing shows until you do." },
  { id:"juco", group:"Cleary University", name:"Great Lakes JUCO Stats", sub:"JUCO scouting", icon:"juco.png",
    url:"Juco-Stats/", repo:"Juco-Stats",
    about:"Great Lakes junior college stats for scouting." },

  { id:"wln", group:"Walled Lake Northern", name:"WLN Pitching", sub:"Walled Lake Northern", icon:"wln.png",
    url:"WLN-Pitching/", repo:"WLN-Pitching",
    about:"Walled Lake Northern pitching." },

  { id:"fantasy-hub", group:"Fantasy", name:"Fantasy HQ", sub:"Main screen for every league and tool", icon:"fantasy-hub.png",
    url:"fantasy-hub/", repo:"fantasy-hub", stats:"sleeper",
    about:"The home screen for every Sleeper league and fantasy tool: game day, survivor, dynasty, the salary league and the Moneyball board." },
  { id:"sunday-board", group:"Fantasy", name:"Sunday Board", sub:"Live game-day dashboard · all Sleeper leagues", icon:"sunday-board.png",
    url:"fantasy-hub/sunday-board/", repo:"fantasy-hub", path:"sunday-board", stats:"sleeper",
    about:"Live game-day dashboard for every Sleeper league: scores, who's playing and who's left." },
  { id:"moneyball", group:"Fantasy", name:"Moneyball Board", sub:"Stat lab, trades and the Moneyball Playbook", icon:"moneyball.png",
    url:"moneyball-board/", repo:"moneyball-board",
    about:"Stat lab, trade tools and the Moneyball Playbook." },
  { id:"salary", group:"Fantasy", name:"Salary League", sub:"Dynasty Contract League · Formula Lab · Negotiation Room", icon:"dynasty.png",
    url:"dynasty-contract-league/", repo:"dynasty-contract-league",
    about:"Dynasty Contract League: $1,000 hard cap, contracts on every pick, and free-agent agents who remember lowballs. The Formula Lab and Negotiation Room live in its League tab." },
  { id:"rookie", group:"Fantasy", name:"2027 Rookie Board", sub:"Rookie rankings", icon:"rookie.png",
    url:"rookie-board/", repo:"rookie-board",
    about:"Superflex PPR rookie scouting: position boards, a Top 35 with tiers, a 10-team mock and league-specific targets." },
  { id:"parlay", group:"Fantasy", name:"Group Parlay", sub:"Weekly group picks", icon:"parlay.png",
    url:"group-parlay/", repo:"group-parlay",
    about:"Weekly NFL group picks: everyone votes and the group builds the parlay." },

  { id:"card-desk", group:"Sports Cards", name:"Card Desk", sub:"Underpriced cards on eBay · passcode", icon:"card-desk.png",
    url:"https://card-desk.pages.dev/",
    about:"Finds eBay card auctions and Buy It Now listings priced under what the card really sells for, across every MLB, NBA and NFL team. Swipe through deals one at a time, check the recent sales and save the good ones. Private: it opens with a passcode." },
  { id:"slab-book", group:"Sports Cards", name:"Slab Book", sub:"Sports card collection · invite only", icon:"slab-book.png",
    url:"slab-book/", repo:"KeeganBeckstrom-CU.github.io", path:"slab-book",
    about:"A sports card collection in slabs and toploaders: photos, details, sold prices and a should-I-grade-it calculator. Private: you need an invite from Keegan to sign in." },

  { id:"beer", group:"Work & Home", name:"Beer Stocking", sub:"Backstock & Truck Day", icon:"beer.png",
    url:"Beer-Stocking/", repo:"Beer-Stocking",
    about:"Backstock pulls and Truck Day for the stocking job." },
  { id:"timlin", group:"Work & Home", name:"Timlin HQ", sub:"Home efficiency app", icon:"timlin.png",
    url:"Timlin-HQ/", repo:"Timlin-HQ",
    about:"Home efficiency app." },

  { id:"the-record", group:"News & Politics", name:"The Record", sub:"Fact-checked stories · Congress votes · who funds who", icon:"the-record.png",
    url:"the-record/", repo:"KeeganBeckstrom-CU.github.io", path:"the-record",
    about:"Posts from the feed checked against the facts, in plain language: what happened, where it stands now, how the news covered it and how it affects you. Plus how every member of Congress voted and who funds them, from Voteview and FEC records." },

  { id:"basepaths-next", group:"Work in progress", wip:"Test build", name:"Basepaths", sub:"Try new Basepaths changes before families see them", icon:"basepaths.png",
    url:"bigdawgz-dugout-next/", repo:"bigdawgz-dugout-next",
    about:"The Basepaths test copy. New changes land here first, running on sample data, before they go to the real app." },
  { id:"survivor", group:"Work in progress", wip:"New", name:"Survivor Path Planner", sub:"Sleeper survivor pool picks · saves on this phone", icon:"survivor.png",
    url:"fantasy-hub/survivor/", repo:"fantasy-hub", path:"survivor",
    about:"Plan survivor pool picks week by week. Picks save on the phone you use." }
];
