# Fact sources for "Fact or hocus pocus?"

The vetted list behind the learning game: every claim, its verdict, the numbers that must stay exact, and the study it comes from. parts/learn-facts.js holds the wording the player sees; tests/learn.test.js checks that each id's verdict and source there match this file.

Format: `id | verdict | claim to show | what is actually true (numbers to keep) | source`
Verdict is what the player should tap: TRUE or MYTH. The wording may change; the verdict, the numbers and the source must not drift. No health advice, and never these words: sick, ill, anxiety, anxious, depress, insomnia, diagnos, disorder, therapy. Hedge single studies ("in one lab study", "in experiments").

## focus (14)
f01 | MYTH | Humans now have an 8-second attention span, shorter than a goldfish. | The figure appeared in a 2015 marketing report, which took it from a website that could not show its source; attention depends on the task, and there is no evidence goldfish have short attention spans. | Maybin, BBC More or Less, 2017
f02 | MYTH | Switching back and forth between two easy tasks is as quick as doing one and then the other. | Every switch costs time, and the cost grows as the tasks get more complex. | Rubinstein, Meyer & Evans, 2001
f03 | TRUE | When you leave a task unfinished, part of your attention stays stuck on it. | "Attention residue": people did worse on the next task when the previous one was left unfinished. | Leroy, 2009
f04 | TRUE | A phone notification can hurt your work even if you never pick the phone up. | Just receiving a notification worsened performance on an attention-demanding task. | Stothart, Mitchum & Yehnert, 2015
f05 | MYTH | People who multitask a lot tend to get good at it. | Heavy multitaskers scored lower on a real multitasking test and overrated their own ability. | Sanbonmatsu, Strayer, Medeiros-Ward & Watson, 2013
f06 | TRUE | After an interruption, office workers often take more than twenty minutes to get back to what they were doing. | A field study of 24 information workers found interrupted work was usually resumed the same day, but on average about 25 minutes later, after two other tasks. | Mark, Gonzalez & Harris, 2005
f07 | MYTH | Listening to Mozart makes you smarter. | The 1993 study found a brief boost, lasting 10 to 15 minutes, on spatial reasoning tasks; a 2010 meta-analysis of about 40 studies found little evidence of a special Mozart effect. | Pietschnig, Voracek & Formann, 2010
f08 | TRUE | Music with lyrics tends to hurt reading comprehension more than music without. | Readers understood less with lyrical music than with instrumental music or quiet. | Perham & Currie, 2014
f09 | TRUE | A walk among trees restores attention better than a walk down a busy street. | People improved on an attention test after a nature walk, not after a city walk. | Berman, Jonides & Kaplan, 2008
f10 | MYTH | With practice, your brain can give full attention to two demanding tasks at once. | Two tasks that each need a decision queue at a mental bottleneck, so one waits for the other; practice can shrink the wait, but for demanding tasks it does not remove it. | Pashler, 1994
f11 | TRUE | People's minds wander for nearly half of their waking moments. | A phone-sampling study of 2,250 adults found minds were wandering in 46.9% of samples. | Killingsworth & Gilbert, 2010
f12 | TRUE | Taking your mind off a long, dull task for a moment helps you stay focused on it. | People who switched to another task for a few seconds, twice in 50 minutes, held their performance; those who never looked away declined. (The "breaks" were brief switches, not rest.) | Ariga & Lleras, 2011
f13 | TRUE | Hearing half of a phone call distracts more than hearing both sides of a conversation. | The "halfalogue": unpredictable half-conversations hurt attention more than full ones. | Emberson, Lupyan, Goldstein & Spivey, 2010
f14 | TRUE | Doodling during a dull phone message can help you remember more of it. | In one experiment, people who shaded shapes while listening recalled 29% more than those who only listened; later studies have had mixed results. | Andrade, 2010

## sleep (15, sleep and energy)
s01 | TRUE | Being a morning lark or a night owl is partly written in your genes. | A study of nearly 700,000 people found 351 genetic regions linked to being a morning person. | Jones et al., 2019
s02 | MYTH | Sleeping in at the weekend makes up for a week of short nights. | In a lab study, sleeping in at the weekend did not undo the measured effects of a week of short nights. (What the study measured was metabolic, so say "measured effects", not "tiredness".) | Depner et al., 2019
s03 | MYTH | Caffeine taken six hours before bed is early enough to leave your sleep untouched. | In a study of 12 people, a large dose of caffeine (400 mg, about what a very large coffee holds) taken 6 hours before bed still cut measured sleep by more than an hour. | Drake, Roehrs, Shambroom & Roth, 2013
s04 | MYTH | For a quick boost, a 30-minute nap usually beats a 10-minute nap. | In one study after a short night, the 10-minute nap gave the fastest benefit, some of it lasting over two hours; the 30-minute nap brought grogginess first. | Brooks & Lack, 2006
s05 | MYTH | The afternoon slump is caused by eating a big lunch. | The early-afternoon dip is part of the body's daily rhythm and shows up even with no lunch. | Monk, 2005
s06 | MYTH | The expert advice for adults is eight hours of sleep a night. | Expert consensus is seven or more hours for adults, and the need varies from person to person. | Watson et al., 2015
s07 | TRUE | Bright screens before bed can push your body clock later. | Reading on a light-emitting screen before bed delayed the body's sleep signal and reduced next-morning alertness, compared with a printed book. | Chang, Aeschbach, Duffy & Czeisler, 2015
s08 | TRUE | After 17 hours awake, people perform about as badly as with a blood alcohol level of 0.05%. | Measured on a tracking task in a lab. | Dawson & Reid, 1997
s09 | TRUE | Daylight helps set your body clock. | A week of camping with only natural light shifted people's body clocks about two hours earlier, so their sleep hormone rose near sunset and fell near sunrise. | Wright et al., 2013
s10 | TRUE | People who are short on sleep often do not notice how much slower they have become. | After two weeks at six hours a night, performance kept dropping while people's own sleepiness ratings levelled off. | Van Dongen, Maislin, Mullington & Dinges, 2003
s11 | TRUE | Writing tomorrow's to-do list at bedtime can help you fall asleep faster. | 57 adults: those who wrote a to-do list fell asleep about nine minutes sooner than those who wrote what they had already finished. | Scullin et al., 2018
s12 | MYTH | Night owls are just lazy. | Chronotype is partly genetic and varies widely; owls forced onto early schedules live with "social jetlag". | Wittmann, Dinich, Merrow & Roenneberg, 2006
s13 | TRUE | Teenagers' body clocks run later than adults'. | Sleep timing gets later through the teens and peaks around age 20, then drifts earlier again. | Roenneberg et al., 2004
s14 | TRUE | A single bout of exercise gives your thinking a small, short boost. | A meta-analysis of 79 studies found a small positive effect of one exercise session on cognitive performance. | Chang, Labban, Gapin & Etnier, 2012
s15 | TRUE | People who switch off from work in the evening tend to feel fresher the next morning. | In a diary study of 166 employees over a work week, evenings with less mental detachment from work were followed by more tiredness the next morning. | Sonnentag, Binnewies & Mojza, 2008

## habits (15, habits and motivation)
h01 | MYTH | It takes 21 days to form a habit. | In a 12-week study the median was 66 days; estimates ranged from 18 to 254 days depending on the person and the habit, the longest projected past the end of the study. | Lally, van Jaarsveld, Potts & Wardle, 2010
h02 | MYTH | Skip one day and a new habit is back to square one. | Missing a single day did not noticeably affect how the habit formed. | Lally, van Jaarsveld, Potts & Wardle, 2010
h03 | TRUE | Plans shaped like "if X happens, I will do Y" make people more likely to follow through. | A meta-analysis of 94 studies found a medium-to-large effect of these if-then plans on reaching goals. | Gollwitzer & Sheeran, 2006
h04 | TRUE | People are more likely to start on a goal after a "fresh start" such as a Monday, a new month or a birthday. | Gym visits and goal commitments rose right after these temporal landmarks. | Dai, Milkman & Riis, 2014
h05 | TRUE | Pairing a chore with something you enjoy can make you do the chore more often. | People allowed to hear gripping audiobooks only at the gym went more often at first ("temptation bundling"). | Milkman, Minson & Volpp, 2014
h06 | MYTH | Science has proven that willpower runs down like a battery. | A 23-lab replication with over 2,000 people found an effect close to zero; the idea is still debated. | Hagger et al., 2016
h07 | TRUE | We speed up as we get closer to a goal. | Coffee-shop customers bought faster as their loyalty card neared the free coffee (the goal-gradient effect). | Kivetz, Urminsky & Zheng, 2006
h08 | TRUE | A head start makes people more likely to finish, even when it is not real progress. | Car-wash cards needing 10 stamps with 2 given free were completed by 34% of people; cards needing 8 stamps by 19%. | Nunes & Drèze, 2006
h09 | TRUE | On people's best work days, the most common event is progress on meaningful work, even a small step. | In about 12,000 diary entries from 238 professionals on creative project teams, progress on meaningful work was the event most often linked to their best days (the progress principle). | Amabile & Kramer, 2011
h10 | MYTH | Promising children a prize for drawing makes them draw more in their own free time later. | Children promised a prize for drawing later drew less in their free time than children given no prize or a surprise one; expected rewards can crowd out enjoyment. | Lepper, Greene & Nisbett, 1973
h11 | MYTH | Vividly picturing your success usually makes you work harder for it. | Pleasant fantasies about an ideal future lowered people's energy to pursue it. | Kappes & Oettingen, 2011
h12 | MYTH | Procrastination is mostly a time-management problem. | Researchers describe it as short-term mood repair: putting off a task to avoid the feeling it brings. | Sirois & Pychyl, 2013
h13 | TRUE | Forgiving yourself for procrastinating can mean less procrastinating next time. | In a study of 119 first-year students, those who forgave themselves for procrastinating before the first exam procrastinated less before the second; this was a link observed over time, not an experiment. | Wohl, Pychyl & Bennett, 2010
h14 | TRUE | Making a temptation harder to reach works better than resisting it in the moment. | A review of self-control research argued that changing the situation early often works better than relying on willpower in the moment (situational self-control). | Duckworth, Gendler & Gross, 2016
h15 | MYTH | Resolutions to quit something succeed more often than resolutions to start something. | After a year, 59% of people with "start doing" goals counted themselves successful, against 47% with "stop doing" goals. | Oscarsson, Carlbring, Andersson & Rozental, 2020

## planning (13, planning and time)
p01 | MYTH | Once you have been late on past projects, you estimate the next one accurately. | The planning fallacy: students expected to finish their thesis in 34 days and took 56; in other studies, students who said past work finished close to the deadline still expected to finish early. | Buehler, Griffin & Ross, 1994
p02 | TRUE | Given more time than a task needs, people tend to use it all. | People given extra time for a task worked more slowly to fill it (Parkinson's law in the lab). | Bryan & Locke, 1967
p03 | TRUE | People often pick a trivial urgent task over an important one with a bigger payoff. | The "mere urgency effect": people chose a task with a short deadline even when it paid less than the other task. | Zhu, Yang & Hsee, 2018
p04 | MYTH | The 25-minute Pomodoro is the scientifically optimal work block. | Its inventor chose 25 minutes with a tomato-shaped kitchen timer in the late 1980s; breaks help, but no study crowns 25. | Cirillo, 2006
p05 | MYTH | "Just do your best" beats a specific, difficult goal. | Decades of studies show specific, challenging goals lead to higher performance than vague ones. | Locke & Latham, 2002
p06 | TRUE | Making a concrete plan for an unfinished task stops it from nagging at you. | Unfinished goals intruded on people's thoughts until they wrote down a specific plan. | Masicampo & Baumeister, 2011
p07 | TRUE | People often do better on demanding thinking at their own best time of day. | Many studies find people do better on demanding tasks at their preferred time of day, though not every study does (the synchrony effect). | Schmidt, Collette, Cajochen & Peigneux, 2007
p08 | MYTH | People do their best work when they are free to hand everything in at the end. | Students with evenly spaced deadlines did better than those free to hand everything in at the end. | Ariely & Wertenbroch, 2002
p09 | TRUE | Thinking about the obstacle as well as the goal makes follow-through more likely. | Schoolchildren taught to picture the wish, then the obstacle, then an if-then plan improved their grades and attendance. | Duckworth, Kirby, Gollwitzer & Oettingen, 2013
p10 | TRUE | A simple checklist can cut errors even among experts. | After eight hospitals brought in a 19-item surgical checklist, major complications fell from 11% to 7%; later results were mixed, and a study across Ontario found no clear drop. | Haynes et al., 2009
p11 | MYTH | Getting up at 5 a.m. makes anyone more productive. | Time-of-day effects depend on your body clock: owls peak later, larks earlier. | Schmidt, Collette, Cajochen & Peigneux, 2007
p12 | TRUE | Even elite performers rarely sustain more than about four hours of intense practice a day. | Top student violinists practised alone for about 3.5 hours a day, split into sessions with rests; across fields, the researchers found deliberate practice rarely went past about four hours a day. | Ericsson, Krampe & Tesch-Römer, 1993
p13 | MYTH | Keeping track of your progress does little to help you reach a goal. | A meta-analysis of 138 studies found that monitoring progress helps, more so when it is written down or shared. | Harkin et al., 2016

## learning (13, learning and the brain)
l01 | TRUE | Testing yourself beats rereading for long-term memory. | A week later, students who took practice tests remembered more than students who reread the text. | Roediger & Karpicke, 2006
l02 | TRUE | Spreading study over several days beats cramming the same hours into one. | A review covering 317 experiments confirmed the spacing effect. | Cepeda, Pashler, Vul, Wixted & Rohrer, 2006
l03 | MYTH | Students often learn more when lessons match their own learning style: visual, auditory or hands-on. | A major review found almost no evidence that matching teaching to a learning style improves learning. | Pashler, McDaniel, Rohrer & Bjork, 2008
l04 | MYTH | Highlighting and rereading are among the most effective ways to study. | A review of ten techniques rated both as low utility; practice testing and spaced practice came out on top. | Dunlosky, Rawson, Marsh, Nathan & Willingham, 2013
l05 | TRUE | Expecting to teach something helps you learn it better yourself. | Students told they would teach a passage recalled it better than students told they would be tested. | Nestojko, Bui, Kornell & Bjork, 2014
l06 | MYTH | An all-nighter after studying can help you keep more of what you learned. | Sleep after learning helps strengthen new memories, and people kept awake all night after learning remember less of it later. | Stickgold, 2005
l07 | MYTH | Some people are left-brained and logical, others right-brained and creative. | Brain scans of 1,011 people showed no sign that individuals favour one side of the brain overall. | Nielsen, Zielinski, Ferguson, Lainhart & Anderson, 2013
l08 | MYTH | For remembering it later, practising one type of problem in a block beats mixing different types. | Students who practised mixed (interleaved) maths problems did worse during practice but scored far higher on a test a week later than those who practised in blocks. | Rohrer & Taylor, 2007
l09 | TRUE | Practice that feels harder and slower often leads to better memory later. | "Desirable difficulties": conditions that slow learning down can improve long-term retention. | Bjork, 1994
l10 | TRUE | We forget fastest right after learning, then more and more slowly. | Ebbinghaus measured this curve on himself in 1885; a 2015 study repeated his experiment with one person and found the same shape. | Murre & Dros, 2015
l11 | TRUE | You remember an answer better when you come up with it yourself than when you read it. | The generation effect. | Slamecka & Graf, 1978
l12 | MYTH | Brain-training games tend to make you smarter in general. | In a six-week test with 11,430 people, players improved at the games they practised, with no carry-over to other thinking tasks. | Owen et al., 2010
l13 | MYTH | We only use 10% of our brains. | Brain scans show activity in every part of the brain, though not all at once; the brain is about 2% of body weight and uses about 20% of the body's resting energy. | Raichle & Gusnard, 2002

## plan science (task tag -> fact id, shown next to the plan's "why")
anchor -> f04 | recovery -> s09 | defense -> h14 | keystone -> p07 | avoidance -> h12 | support -> f02 | win -> h09 | close -> p06 | body -> s14 | rest -> s15 | practice -> l02
The task title can change this: a defense task whose title starts with "Tell someone" and a win task whose title contains "make the bed" show no study line, a defense task whose title contains "brain dump" shows the line of p06, and the stretch tag has no study line.

Totals: 70 facts, 31 MYTH and 39 TRUE.
