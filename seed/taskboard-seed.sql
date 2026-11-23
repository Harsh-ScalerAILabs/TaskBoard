-- TaskBoard seed data, exported from a local database by scripts/export-seed.mjs.
-- Contains real employee names and emails: keep this repository private.
-- No sessions or passwords are included; sign in with Google.
-- Load with: pnpm db:seed (into a freshly migrated, empty database only).
-- alembic_version: 0002
\set ON_ERROR_STOP on
BEGIN;
-- Replaces only the defaults that migrations insert; pnpm db:seed refuses to run if real data exists.
TRUNCATE "teams", "designations", "employment_types", "users", "members", "category_editors", "assignments", "priorities", "notifications", "audit", "meta", "workspace_settings" RESTART IDENTITY CASCADE;

COPY "teams" ("id", "name", "section", "position", "pinned") FROM stdin;
1	Devs	Devs	4	0
2	QA	QA	5	0
3	MultiRL	MultiRL	1	0
4	Evals	Evals	2	0
5	Platform	Platform	3	0
7	Coding RL	Coding RL	6	0
8	asda	Devs	4	0
\.

COPY "designations" ("id", "name", "position") FROM stdin;
1	QA	0
2	QA Full Time	1
3	QA Lead	2
4	MTS Intern	3
5	MTS 1	4
6	MTS 2	5
\.

COPY "employment_types" ("key", "name", "position") FROM stdin;
contract	Contract	2
full_time	Full-time	0
intern	Intern	1
\.

COPY "users" ("id", "email", "name", "role", "teamid", "salt", "hash") FROM stdin;
1	admin@scalerailabs.com	Workspace admin	viewer	\N	google	b7f404016893ca85d6625d4c2c64f324f78758f2406730b7a5bc7d1b4d784f35
2	harsh.ranjan@scalerailabs.com	Harsh Ranjan	admin	\N	google	b7f404016893ca85d6625d4c2c64f324f78758f2406730b7a5bc7d1b4d784f35
3	akshat.kushwaha@scalerailabs.com	Akshat Kushwaha	admin	\N	google	b7f404016893ca85d6625d4c2c64f324f78758f2406730b7a5bc7d1b4d784f35
\.

COPY "members" ("id", "name", "email", "teamid", "position", "namebold", "copyof", "designationid", "employmenttype", "joinedon") FROM stdin;
1	Surya Teja Reddy	surya@scalerailabs.com	1	0	0	\N	\N	\N	\N
2	Sagar Kumar Giri		1	1	1	\N	\N	\N	\N
3	Bhavya Talwar		1	103	1	\N	\N	\N	\N
4	Mayank Vashisht	mayank.vashisht@scalerailabs.com	1	101	0	\N	\N	\N	\N
5	Harsh Kumar 4	harsh.kumar.04@scalerailabs.com	1	102	0	\N	\N	\N	\N
6	Rudhar Bajaj	rudhar.bajaj@scalerailabs.com	1	2	0	\N	\N	\N	\N
7	Kartavya Panchal	kartavya.panchal@scalerailabs.com	1	3	0	\N	\N	\N	\N
8	Abdul Kalam Azad	abdul.kalam.azad@scalerailabs.com	1	4	1	\N	\N	\N	\N
9	Saptak Banerjee	saptak.banerjee@scalerailabs.com	1	104	0	\N	\N	\N	\N
10	Swyam Yadav	Swyam.Yadav@scalerailabs.com	1	5	0	\N	\N	\N	2026-11-22
11	Shivangi Jain		1	12	0	\N	\N	\N	\N
12	Paladugula Phani Chakra	paladugulaphani.chakra@scalerailabs.com	1	6	0	\N	\N	\N	\N
13	Krishna Bharathi		1	7	0	\N	\N	\N	\N
14	Yash Pratap Singh		1	8	0	\N	\N	\N	\N
15	Aditya Bhandari		1	38	0	\N	\N	\N	\N
16	Pragya Tripathi	Pragya.Tripathi@scalerailabs.com	1	9	0	\N	\N	\N	\N
17	Raj Mehrotra		1	10	0	\N	\N	\N	\N
18	Namith Raj	namithraj.do@scalerailabs.com	1	11	0	\N	\N	\N	\N
19	Anurag Maurya	anurag.maurya@scalerailabs.com	1	13	0	\N	\N	\N	\N
20	Prathmesh S		1	14	0	\N	\N	\N	\N
21	Nouman Khan		1	15	0	\N	\N	\N	\N
22	Shashank Singh	shashank.singh@scalerailabs.com	1	16	0	\N	\N	\N	\N
23	Mallika		1	17	0	\N	\N	\N	\N
24	Abhi Gandhi		1	18	0	\N	\N	full_time	\N
25	Thrishal Doma		1	19	0	\N	\N	\N	\N
26	Tushar		1	20	0	\N	\N	\N	\N
27	Shakthi Jashwanth C H		1	21	0	\N	\N	\N	\N
28	Satvik Tiwari		1	22	0	\N	\N	\N	\N
29	Tanay Prabhakar		1	23	0	\N	\N	\N	\N
30	Kumar Kartikay	kumar.kartikay@scalerailabs.com	1	24	0	\N	\N	\N	\N
31	Sandesh Chaudhary		1	25	0	\N	\N	\N	\N
32	Vimal Yadav	Vimal.Yadav@scalerailabs.com	1	26	0	\N	\N	\N	\N
33	Suryansh Kumar		1	27	0	\N	\N	\N	\N
34	Garvit	garvit.sachdeva@scalerailabs.com	1	28	0	\N	\N	\N	\N
35	Dev Khera	dev.khera@scalerailabs.com	1	29	0	\N	\N	\N	\N
36	Aditya Dutt	aditya@scalerailabs.com	1	30	0	\N	\N	full_time	\N
37	Ashutosh Kumar	ashutosh.kumar@scalerailabs.com	3	31	0	\N	\N	\N	\N
38	Shaurya Verma	shaurya.verma@scalerailabs.com	3	32	0	\N	\N	\N	\N
39	Thrishal Madasu		3	33	0	\N	\N	\N	\N
40	Lakshay Jagga		3	34	0	\N	\N	\N	\N
41	Einstein	einstein.ellandala@scalerailabs.com	3	35	0	\N	\N	\N	\N
42	Shubham Kumar	Shubham.Kumar@scalerailabs.com	3	36	0	\N	\N	\N	\N
43	Ritesh Prajapati		3	37	0	\N	\N	\N	\N
44	Amrinder Singh	amrinder.singh@scalerailabs.com	3	39	0	\N	\N	\N	\N
45	Lakshya Bagani	lakshya.bagani@scalerailabs.com	3	40	0	\N	\N	\N	\N
46	Punya		3	41	0	\N	\N	\N	\N
47	Devansh		4	42	0	\N	\N	\N	\N
48	Swayam Prasad Sah	swayam@scalerailabs.com	4	43	0	\N	\N	\N	\N
49	Mohit Kumar	mohit.kumar@scalerailabs.com	4	44	0	\N	\N	\N	\N
50	Jills Patel	jils.patel@scalerailabs.com	4	45	0	\N	\N	\N	\N
51	Jaivardhan D Rao	jaivardhan.rao@scalerailabs.com	4	46	0	\N	\N	\N	\N
52	Aashirvad Bajpai		4	47	0	\N	\N	\N	\N
53	Pratyush Mohanti		4	48	0	\N	\N	\N	\N
54	Likhitha		2	49	0	\N	\N	\N	\N
55	Vivek DK		2	50	0	\N	\N	\N	\N
56	Kaif		2	51	0	\N	\N	\N	\N
57	Pranav	pranav.a@scalerailabs.com	2	52	0	\N	\N	\N	\N
58	Sai Ganesh	konda.ganesh@scalerailabs.com	2	53	0	\N	\N	\N	\N
59	Prerna	prerna.kumari@scalerailabs.com	2	54	0	\N	\N	\N	\N
60	Saurabh Dhami	saurabh.dhami@scalerailabs.com	2	55	0	\N	\N	\N	\N
61	Sangilivijay P R		2	56	0	\N	\N	\N	\N
62	R Ganesh	Rachamalla.Ganesh@scaler.com	2	57	0	\N	\N	\N	\N
63	Samarpan Daniel		2	58	0	\N	\N	\N	\N
64	Shrishti Sahi	srishti.sahi@scalerailabs.com	2	59	0	\N	\N	\N	\N
65	Omkar		2	60	0	\N	\N	\N	\N
66	Madhav Kartheek		2	61	0	\N	\N	\N	\N
67	Harika		2	62	0	\N	\N	\N	\N
68	Banala Tharun		2	63	0	\N	\N	\N	\N
69	Soumya Ranjan	Soumya.Parida@scaler.com	2	64	0	\N	\N	\N	\N
70	Anil Jangid	anil.jangid@scalerailabs.com	2	65	0	\N	\N	\N	\N
71	Divyansh	divyansh.kartik@scalerailabs.com	2	66	0	\N	\N	\N	\N
72	Modini Varalakshmi Sirisetti		2	67	0	\N	\N	\N	\N
73	Shivam	shivam.wadkar@scalerailabs.com	2	68	0	\N	\N	\N	\N
74	Sharma Tarunam		2	69	0	\N	\N	\N	\N
75	Bhuvaneshwaran		2	70	0	\N	\N	\N	\N
76	Khushi		2	71	0	\N	\N	\N	\N
77	Arnav		2	72	0	\N	\N	\N	\N
78	Tharun Kishore		2	73	0	\N	\N	\N	\N
79	Rakesh		2	74	0	\N	\N	\N	\N
80	Sudipta	sudipta.roy@scaler.com	2	75	0	\N	\N	\N	\N
81	Narasimha		2	76	0	\N	\N	\N	\N
82	Vadde Vinod		2	77	0	\N	\N	\N	\N
83	Shivraj		2	78	0	\N	\N	\N	\N
84	Prakarsh Goel		2	79	0	\N	\N	\N	\N
85	Vismaya		2	80	0	\N	\N	\N	\N
86	Ayush		2	81	0	\N	\N	\N	\N
87	Avidapu Mounasri		2	82	0	\N	\N	\N	\N
88	Tushar	tushar.harkal@scalerailabs.com	2	83	0	\N	\N	\N	\N
89	Kathan		5	84	0	\N	\N	\N	\N
90	Manaswi		5	85	0	\N	\N	\N	\N
91	Deepak Sharma	deepak.sharma@scalerailabs.com	5	86	0	\N	\N	\N	\N
92	Shreyas	shreyas@scalerailabs.com	1	94	0	\N	\N	\N	\N
93	Ajay Yadav	ajay.yadav@scalerailabs.com	1	95	0	\N	\N	intern	\N
94	Rajveer Singh Khanduja	rajveer.khanduja@scalerailabs.com	1	96	0	\N	\N	\N	\N
95	Lakshya Mewara		1	97	0	\N	\N	\N	\N
96	Netram Faran		1	98	0	\N	\N	\N	\N
97	Raj Prakash		1	99	0	\N	\N	\N	\N
98	Krishna Fojdar		1	100	0	\N	\N	\N	\N
99	Praneeth Jain	praneeth.jain@scalerailabs.com	7	87	0	\N	\N	\N	\N
100	Aashna Dogra	aashna.dogra@scalerailabs.com	7	88	0	\N	2	full_time	\N
101	Raheel Ali		7	89	0	\N	\N	\N	\N
102	Atharv Singhal		7	90	0	\N	\N	\N	\N
103	Parv Goyal		7	91	0	\N	\N	\N	\N
104	R Venugopal Reddy		7	92	0	\N	\N	\N	\N
105	rghi	harsh.ranjan@scalerailabs.com	1	93	0	\N	\N	\N	\N
107	Harsh Ranjan	harsh.ranjan@scalerailabs.com	1	105	0	\N	\N	\N	2026-11-12
108	Akshat Kushwaha	akshat.kushwaha@scalerailabs.com	1	106	0	\N	\N	\N	\N
\.

COPY "category_editors" ("section", "email") FROM stdin;
\.

COPY "assignments" ("memberid", "day", "value") FROM stdin;
1	2026-11-18	
1	2026-11-05	MCP
2	2026-11-04	dfdsfdsfds
2	2026-11-03	dfdsfdsfds
2	2026-11-05	MCP
2	2026-11-18	
3	2026-11-03	dfdsfdsfds
3	2026-11-04	dfdsfdsfds
3	2026-11-05	MCP
4	2026-11-06	AWS ECS - QA
4	2026-11-02	
4	2026-11-03	dfdsfdsfds
4	2026-11-05	MCP / Qlik Sense
4	2026-11-04	dfdsfdsfds
5	2026-11-03	dfdsfdsfds
5	2026-11-05	Qlik Sense
5	2026-11-04	dfdsfdsfds
6	2026-11-05	Qlik Sense
6	2026-11-03	dfdsfdsfds
6	2026-11-04	dfdsfdsfds
6	2026-11-16	
7	2026-11-05	Qlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik Sense
7	2026-11-19	
7	2026-11-18	
7	2026-11-03	dfdsfdsfds
7	2026-11-04	dfdsfdsfds
8	2026-11-05	Qlik Sense
8	2026-11-18	
9	2026-11-05	Qlik Sense
10	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
10	2026-11-18	
10	2026-11-20	
10	2026-11-05	AWS
11	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
11	2026-11-20	
11	2026-11-18	
11	2026-11-05	AWS Code Pipeline
12	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
12	2026-11-20	
12	2026-11-05	AWS Code Commit
12	2026-11-18	
13	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
13	2026-11-05	AWS Code Commit
13	2026-11-20	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
14	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
14	2026-11-05	AWS API Gateway
15	2026-11-05	AWS API Gateway
15	2026-11-03	
15	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd
16	2026-11-05	AWS ECS - QA
16	2026-11-20	
16	2026-11-21	leave
16	2026-11-23	leave
16	2026-11-24	leave
16	2026-11-25	leave
16	2026-11-22	leave
17	2026-11-21	LeaVE
17	2026-11-03	dfdsfdsfds
17	2026-11-05	AWS ECS - QA
18	2026-11-21	
18	2026-11-05	Aws Code Build
18	2026-11-20	sdasjifdj
19	2026-11-05	SAP B1 Fixes / AWS CloudFormation
20	2026-11-05	AWS ECS - QA
21	2026-11-06	AWS ECS - QA
21	2026-11-05	AWS ECS - QA
22	2026-11-05	Medi
23	2026-11-05	VMware vcenter - QA
24	2026-11-05	VMware vcenter - QA
25	2026-11-05	VMware vcenter - QA
26	2026-11-05	Ring Central
27	2026-11-05	Ring Central
28	2026-11-05	Ring Central
29	2026-11-05	Ring Central
30	2026-11-05	H&R Block
31	2026-11-05	H&R Block
32	2026-11-05	Keeper Tax QC
33	2026-11-05	-
34	2026-11-05	-
35	2026-11-05	-
36	2026-11-05	Lexicomp QA
37	2026-11-05	Personal Benchmarking
38	2026-11-05	Personal Benchmarking
39	2026-11-05	SDS
40	2026-11-05	Finance + OAI QA
41	2026-11-05	SDS
42	2026-11-05	MSL + Finance Benchmarking
43	2026-11-05	Personal Benchmarking
54	2026-11-05	Mitti.com
55	2026-11-05	Mitti.com
56	2026-11-05	Mitti.com
57	2026-11-05	H&R Block
58	2026-11-05	VMware vcenter
59	2026-11-05	VMware vcenter
60	2026-11-05	VMware vcenter
61	2026-11-05	VMware vcenter
62	2026-11-05	AWS Cloudformation
63	2026-11-05	AWS Cloudformation
64	2026-11-05	Snyk
65	2026-11-05	Snyk
66	2026-11-05	Verizon
67	2026-11-05	Verizon
68	2026-11-05	multiRL
69	2026-11-05	multiRL
70	2026-11-05	Lightspeed
71	2026-11-05	Lightspeed
72	2026-11-05	Lightspeed
73	2026-11-05	Leave
74	2026-11-05	Odoo
75	2026-11-05	SAP B1
76	2026-11-05	SAP B1
77	2026-11-05	SAP B1
78	2026-11-05	Lexicomp
79	2026-11-05	Lexicomp
80	2026-11-05	Qualys
81	2026-11-05	Qualys
82	2026-11-05	Qualys
83	2026-11-05	Qualys
84	2026-11-05	Qualys
85	2026-11-05	Buildium
86	2026-11-05	Buildium
87	2026-11-05	Buildium
88	2026-11-05	Buildium
107	2026-11-16	crazyyyy
107	2026-11-22	Final check 
107	2026-11-17	Crazyyyy
107	2026-11-18	Crazyyyy
107	2026-11-19	sssss
107	2026-11-25	dfdsfdsfds
107	2026-11-26	dfdsfdsfds
107	2026-11-27	dasdsa
107	2026-11-23	dijbsajdbuash jnjon onioj / onion
107	2026-11-24	dasdsa
107	2026-11-28	lkm nnn oiniknji / oiniojij
\.

COPY "priorities" ("memberid", "day", "priority") FROM stdin;
1	2026-11-18	0
2	2026-11-18	0
4	2026-11-04	1
4	2026-11-02	1
5	2026-11-04	1
6	2026-11-16	0
6	2026-11-04	1
7	2026-11-04	1
7	2026-11-18	0
8	2026-11-18	0
10	2026-11-19	0
10	2026-11-18	0
10	2026-11-20	0
11	2026-11-19	0
11	2026-11-20	0
11	2026-11-18	0
12	2026-11-19	0
12	2026-11-18	0
12	2026-11-20	0
13	2026-11-19	0
14	2026-11-19	0
15	2026-11-19	0
16	2026-11-20	1
16	2026-11-21	0
16	2026-11-22	0
16	2026-11-23	0
16	2026-11-24	0
16	2026-11-25	0
18	2026-11-21	1
107	2026-11-17	0
107	2026-11-23	0
107	2026-11-24	0
107	2026-11-25	0
107	2026-11-26	0
107	2026-11-18	0
\.

COPY "notifications" ("id", "seq", "memberid", "email", "day", "oldvalue", "newvalue", "actor", "status", "attempts", "nextattempt", "error", "slackts", "oldpriority", "newpriority", "created") FROM stdin;
00c3319c-f51b-410e-b245-6cf92a8523a7	57	16	pragya.tripathi@scalerailabs.com	2026-11-23		leave	Harsh Ranjan	blocked	1	1795371439837	recipient_not_allowed	\N	0	0	2026-11-22 17:53:04
0cb7e489-c1cd-4804-8695-3f977fe02fe2	18	4	mayank.vashisht@scalerailabs.com	2026-11-02			Workspace admin	blocked	1	1795371380925	recipient_not_allowed	\N	0	1	2026-11-05 19:14:38
0f3bfe74-c0fc-4372-92c5-1e51997c1b5a	32	12	paladugulaphani.chakra@scalerailabs.com	2026-11-20			Harsh Ranjan	blocked	1	1795371402077	recipient_not_allowed	\N	0	1	2026-11-22 14:59:47
10c96318-ded5-4733-8482-6e6b71fc32ab	73	107	harsh.ranjan@scalerailabs.com	2026-11-23	dijbsajdbuash	dijbsajdbuash jnjon onioj / onion	Harsh Ranjan	sent	1	1795429042055	\N	1795428982.914739	0	0	2026-11-23 10:16:11
116c1793-900d-46dd-a458-18bc5852b338	49	12	paladugulaphani.chakra@scalerailabs.com	2026-11-20			Harsh Ranjan	blocked	1	1795371427756	recipient_not_allowed	\N	1	0	2026-11-22 17:46:30
13087b94-821b-473b-812e-00f6fc364308	39	11		2026-11-19			Harsh Ranjan	blocked	1	1795371412645	missing_email	\N	1	0	2026-11-22 15:02:00
140f5589-973c-48de-846e-6541c8ff7975	11	4	mayank.vashisht@scalerailabs.com	2026-11-04	dfdsfdsfds	dfdsfdsfds	Workspace admin	blocked	1	1795371370350	recipient_not_allowed	\N	0	1	2026-11-05 18:01:05
1de60136-c62f-4cef-ae27-224ecc5df325	36	11		2026-11-18			Harsh Ranjan	blocked	1	1795371408115	missing_email	\N	1	0	2026-11-22 15:01:58
209d19ce-e28f-49f1-b240-ecf2b9192fdc	51	18	namithraj.do@scalerailabs.com	2026-11-21			Harsh Ranjan	blocked	1	1795371430774	recipient_not_allowed	\N	0	1	2026-11-22 17:48:56
20d38b1c-0302-442b-9db8-2f569e242b41	3	4	mayank.vashisht@scalerailabs.com	2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371358258	recipient_not_allowed	\N	0	0	2026-11-05 17:53:39
25f2e849-2080-4c9d-9fe4-7da57821e284	43	10	swyam.yadav@scalerailabs.com	2026-11-19	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371418690	recipient_not_allowed	\N	1	0	2026-11-22 17:44:48
27ba2b7b-048c-4c09-9858-2f319813e178	70	107	harsh.ranjan@scalerailabs.com	2026-11-28	lkm	lkm nnn oiniknji / oiniojij	Harsh Ranjan	sent	1	1795429038857	\N	1795428979.811639	0	0	2026-11-23 10:15:58
3125c949-2cf3-4174-984a-42821074768b	9	4	mayank.vashisht@scalerailabs.com	2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371367327	recipient_not_allowed	\N	0	0	2026-11-05 17:53:43
33a24eda-564f-45c5-ac51-fde6daf4356b	10	5	harsh.kumar.04@scalerailabs.com	2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371368839	recipient_not_allowed	\N	0	0	2026-11-05 17:53:43
346b60f5-a1ce-4a3f-9991-1e3a1d558c5b	66	107	harsh.ranjan@scalerailabs.com	2026-11-23		dijbsajdbuash	Harsh Ranjan	sent	1	1795372541243	\N	1795372482.130399	0	0	2026-11-22 18:34:27
35ec9304-6cc1-4f63-b3c0-4361db3bf446	6	7	kartavya.panchal@scalerailabs.com	2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371362794	recipient_not_allowed	\N	0	0	2026-11-05 17:53:39
366fc74d-5e5e-4f0b-92ad-d800fd48b7dc	69	107	harsh.ranjan@scalerailabs.com	2026-11-28		lkm	Harsh Ranjan	ignored	0	0	ignored_by_admin	\N	0	0	2026-11-22 18:54:54
3c1ed899-62d5-4617-a5f6-fbeda45c0bbe	2	3		2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371356746	missing_email	\N	0	0	2026-11-05 17:53:39
3cab710f-f216-4fd9-9413-0cf2a8593c08	62	107	harsh.ranjan@scalerailabs.com	2026-11-22	there is a chnage again	Final check 	Harsh Ranjan	sent	1	1795372065148	\N	1795372006.008649	0	0	2026-11-22 18:26:45
3f130e87-42cd-4aaf-af28-e170cbe38ac7	42	10	swyam.yadav@scalerailabs.com	2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371417181	recipient_not_allowed	\N	1	1	2026-11-22 17:44:19
4465c01a-ecdf-4a8f-81a1-918b8c17347b	60	107	harsh.ranjan@scalerailabs.com	2026-11-22		hehe you got a job	Harsh Ranjan	sent	1	1795371634496	\N	1795371575.438009	0	0	2026-11-22 18:19:27
4812baae-431d-4fbc-b880-61ed26271d4c	38	12	paladugulaphani.chakra@scalerailabs.com	2026-11-19			Harsh Ranjan	blocked	1	1795371411132	recipient_not_allowed	\N	1	0	2026-11-22 15:01:59
4a6fd5b2-c589-45cd-980c-e60bfa304f97	71	107	harsh.ranjan@scalerailabs.com	2026-11-23	dijbsajdbuash	dijbsajdbuash	Harsh Ranjan	sent	1	1795429039947	\N	1795428980.908239	0	1	2026-11-23 10:16:04
522dd575-ab9e-4c75-9aa4-bb5cc5ba2974	34	8	abdul.kalam.azad@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371405096	recipient_not_allowed	\N	1	0	2026-11-22 15:01:56
5473dbe4-4885-4977-ba64-00f1f8b71024	19	17		2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371382440	missing_email	\N	0	0	2026-11-05 19:25:36
56de48d6-ec6c-406e-bb6f-d1d5d87375fe	21	6	rudhar.bajaj@scalerailabs.com	2026-11-16			Workspace admin	blocked	1	1795371385460	recipient_not_allowed	\N	1	0	2026-11-22 12:39:41
5a2c1754-a1ab-4850-bd64-1b448f334c88	68	107	harsh.ranjan@scalerailabs.com	2026-11-27		dasdsa	Harsh Ranjan	ignored	0	0	ignored_by_admin	\N	0	0	2026-11-22 18:34:54
60b843c7-23e2-472b-b02a-4fbfaa6d0ab9	33	7	kartavya.panchal@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371403586	recipient_not_allowed	\N	1	0	2026-11-22 15:01:56
62ad7ee7-d9e4-420a-9042-2d0c851e5c6e	55	17		2026-11-21		LeaVE	Harsh Ranjan	blocked	1	1795371436819	missing_email	\N	0	0	2026-11-22 17:50:36
6387f663-33a8-4a40-ac1f-50569b1add11	63	107	harsh.ranjan@scalerailabs.com	2026-11-16		crazyyyy	Harsh Ranjan	sent	1	1795372109771	\N	1795372050.662209	0	0	2026-11-22 18:27:29
63c3e2b6-76ef-4024-ad71-e6f78a164f3f	64	107	harsh.ranjan@scalerailabs.com	2026-11-17		Crazyyyy	Harsh Ranjan	sent	1	1795372132348	\N	1795372073.127269	0	0	2026-11-22 18:27:52
6a89151b-154b-40f6-b2f2-070d3240e990	16	7	kartavya.panchal@scalerailabs.com	2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371377903	recipient_not_allowed	\N	0	1	2026-11-05 18:01:10
6bfe48fc-6335-4ba3-9673-c75f0d9cd5ff	17	7	kartavya.panchal@scalerailabs.com	2026-11-05	Qlik Sense	Qlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik Sense	Workspace admin	blocked	1	1795371379413	recipient_not_allowed	\N	0	0	2026-11-05 18:01:56
6e6cc8fb-b6b8-403f-99ba-46beaa519b9a	29	11		2026-11-19			Harsh Ranjan	blocked	1	1795371397547	missing_email	\N	0	1	2026-11-22 14:59:47
6f13cb7f-96b4-4fbf-b7fd-857be6426b1c	22	12	paladugulaphani.chakra@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371386971	recipient_not_allowed	\N	0	1	2026-11-22 14:59:36
73f82ac9-f572-4856-8901-52be0ad83d1a	44	11		2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371420199	missing_email	\N	0	0	2026-11-22 17:44:50
7764c4b2-7ad9-4562-8fab-d4f0a214f032	54	16	pragya.tripathi@scalerailabs.com	2026-11-21		leave	Harsh Ranjan	blocked	1	1795371435304	recipient_not_allowed	\N	0	0	2026-11-22 17:50:31
7e958e96-1928-4869-8fdf-4d4103d7a953	13	4	mayank.vashisht@scalerailabs.com	2026-11-04	dfdsfdsfds	dfdsfdsfds	Workspace admin	blocked	1	1795371373371	recipient_not_allowed	\N	0	1	2026-11-05 18:01:08
7f4962f8-183a-41c3-9ec0-19fa8923b144	52	13		2026-11-20		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371432285	missing_email	\N	0	0	2026-11-22 17:50:08
83343436-7097-4818-977b-321d33ad04f8	46	13		2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371423219	missing_email	\N	0	0	2026-11-22 17:44:50
838edbf6-414a-45f6-b6fe-1f7c00e1448a	26	11		2026-11-18			Harsh Ranjan	blocked	1	1795371393013	missing_email	\N	0	1	2026-11-22 14:59:41
879074db-a9e0-41fe-9ad9-3093ac2dcb5e	5	6	rudhar.bajaj@scalerailabs.com	2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371361280	recipient_not_allowed	\N	0	0	2026-11-05 17:53:39
9576f5c8-8ecb-4432-a497-6dba97f1a7f1	59	16	pragya.tripathi@scalerailabs.com	2026-11-25		leave	Harsh Ranjan	blocked	1	1795371442858	recipient_not_allowed	\N	0	0	2026-11-22 17:53:04
966dae1a-7aaa-4747-8eba-36d655cd3cdc	48	14		2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371426243	missing_email	\N	0	0	2026-11-22 17:44:50
98da1035-1917-4db8-a3fe-4f791fb029e7	61	107	harsh.ranjan@scalerailabs.com	2026-11-22	hehe you got a job	there is a chnage again	Harsh Ranjan	sent	1	1795371928236	\N	1795371870.070179	0	0	2026-11-22 18:24:23
9acf136c-b549-41a4-a8df-08244587aa3d	31	12	paladugulaphani.chakra@scalerailabs.com	2026-11-19			Harsh Ranjan	blocked	1	1795371400568	recipient_not_allowed	\N	0	1	2026-11-22 14:59:47
a10b694f-7404-460b-a78e-48a377873175	23	7	kartavya.panchal@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371388481	recipient_not_allowed	\N	0	1	2026-11-22 14:59:41
a39196f1-c4e5-4133-86f9-b9eef73391ff	25	10	swyam.yadav@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371391504	recipient_not_allowed	\N	0	1	2026-11-22 14:59:41
a4f8738c-fef2-456b-940a-126519ff4e69	41	11		2026-11-20			Harsh Ranjan	blocked	1	1795371415673	missing_email	\N	1	0	2026-11-22 15:02:03
ad763d46-2858-4b9e-abd3-4841d249c979	50	16	pragya.tripathi@scalerailabs.com	2026-11-20			Harsh Ranjan	blocked	1	1795371429264	recipient_not_allowed	\N	0	1	2026-11-22 17:48:21
ad887b2e-b8d4-4536-8703-360a51a7e2ad	74	107	harsh.ranjan@scalerailabs.com	2026-11-24	dfdsfdsfds	dasdsa	Harsh Ranjan	ignored	0	0	\N	\N	0	0	2026-11-23 17:21:01
af62eaea-0149-4861-8cc3-2948842cb69f	8	3		2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371365817	missing_email	\N	0	0	2026-11-05 17:53:43
b0fd406a-f8c8-4e5d-a1cc-f579e4f1d70e	35	10	swyam.yadav@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371406607	recipient_not_allowed	\N	1	0	2026-11-22 15:01:57
b16fd2b1-54c0-41a5-b023-4bf9267bb0b7	12	4	mayank.vashisht@scalerailabs.com	2026-11-04	dfdsfdsfds	dfdsfdsfds	Workspace admin	blocked	1	1795371371862	recipient_not_allowed	\N	1	0	2026-11-05 18:01:06
b4eb83d5-5f8f-45c7-9dce-cc1f2d5034c9	7	2		2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371364305	missing_email	\N	0	0	2026-11-05 17:53:43
bd31c1f8-a3f0-404e-a160-028f0517732b	37	12	paladugulaphani.chakra@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371409623	recipient_not_allowed	\N	1	0	2026-11-22 15:01:58
c7084979-2446-4bbc-a5c1-ba207c537c74	67	107	harsh.ranjan@scalerailabs.com	2026-11-24		dfdsfdsfds	Harsh Ranjan	sent	1	1795372542311	\N	1795372483.099859	0	0	2026-11-22 18:34:35
c9099a39-2f59-4734-be8f-df5c0e9ecc31	56	16	pragya.tripathi@scalerailabs.com	2026-11-22		leave	Harsh Ranjan	blocked	1	1795371438328	recipient_not_allowed	\N	0	0	2026-11-22 17:50:41
cd03646b-eb65-42de-aebc-1aa57a906aef	45	12	paladugulaphani.chakra@scalerailabs.com	2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371421709	recipient_not_allowed	\N	0	0	2026-11-22 17:44:50
ce8443ed-ae62-4756-8141-c946854d0f2b	4	5	harsh.kumar.04@scalerailabs.com	2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371359772	recipient_not_allowed	\N	0	0	2026-11-05 17:53:39
d3e1c5d8-a81e-4dd9-984d-b77d9ce31c83	20	6	rudhar.bajaj@scalerailabs.com	2026-11-16			Workspace admin	blocked	1	1795371383950	recipient_not_allowed	\N	0	1	2026-11-22 12:39:39
d72b8b89-8024-4f92-8630-dd957739ebc9	72	107	harsh.ranjan@scalerailabs.com	2026-11-23	dijbsajdbuash	dijbsajdbuash	Harsh Ranjan	sent	1	1795429041046	\N	1795428981.859199	1	0	2026-11-23 10:16:05
d7a2c4c0-4bd8-40a7-a42a-c62f22ad63ac	28	10	swyam.yadav@scalerailabs.com	2026-11-20			Harsh Ranjan	blocked	1	1795371396036	recipient_not_allowed	\N	0	1	2026-11-22 14:59:47
d84d7cb8-99ef-4043-a80d-eefbb8207f74	30	11		2026-11-20			Harsh Ranjan	blocked	1	1795371399057	missing_email	\N	0	1	2026-11-22 14:59:47
ea1b3710-236e-4586-88ba-f69cb86a6d9a	14	5	harsh.kumar.04@scalerailabs.com	2026-11-04	dfdsfdsfds	dfdsfdsfds	Workspace admin	blocked	1	1795371374881	recipient_not_allowed	\N	0	1	2026-11-05 18:01:10
eba6264d-c180-4973-94a5-85a6866acd91	27	10	swyam.yadav@scalerailabs.com	2026-11-19			Harsh Ranjan	blocked	1	1795371394523	recipient_not_allowed	\N	0	1	2026-11-22 14:59:47
efc1b78f-257f-4a4f-ab97-64b025c20cf9	47	15		2026-11-19		oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd	Harsh Ranjan	blocked	1	1795371424730	missing_email	\N	0	0	2026-11-22 17:44:50
f38dd85d-5559-4878-8014-55e620741634	53	18	namithraj.do@scalerailabs.com	2026-11-20		sdasjifdj	Harsh Ranjan	blocked	1	1795371433795	recipient_not_allowed	\N	0	0	2026-11-22 17:50:12
f3a35ab5-feaf-4632-8ad0-0c98f5db75a8	24	8	abdul.kalam.azad@scalerailabs.com	2026-11-18			Harsh Ranjan	blocked	1	1795371389994	recipient_not_allowed	\N	0	1	2026-11-22 14:59:41
f3b6da5c-4a0f-4eb8-acbe-713eb06ffda2	1	2		2026-11-03		dfdsfdsfds	Workspace admin	blocked	1	1795371355227	missing_email	\N	0	0	2026-11-05 17:53:34
f618c11a-0825-40f3-94b6-a75109a40e5b	15	6	rudhar.bajaj@scalerailabs.com	2026-11-04		dfdsfdsfds	Workspace admin	blocked	1	1795371376391	recipient_not_allowed	\N	0	1	2026-11-05 18:01:10
fa5c2431-eb9b-49f9-860e-a66a2a8bdafc	40	10	swyam.yadav@scalerailabs.com	2026-11-20			Harsh Ranjan	blocked	1	1795371414158	recipient_not_allowed	\N	1	0	2026-11-22 15:02:02
fc4c20bd-93e0-4975-b2f5-ccbd2ecc0909	58	16	pragya.tripathi@scalerailabs.com	2026-11-24		leave	Harsh Ranjan	blocked	1	1795371441347	recipient_not_allowed	\N	0	0	2026-11-22 17:53:04
fdb29aa9-2725-45d9-b3ee-757347885f13	65	107	harsh.ranjan@scalerailabs.com	2026-11-19		sssss	Harsh Ranjan	sent	1	1795372331561	\N	1795372273.256109	0	0	2026-11-22 18:31:11
\.

COPY "audit" ("id", "actor", "action", "details", "created") FROM stdin;
1	1	/api/team	{"name":"asda","section":"Devs","revision":0}	2026-11-05 17:06:48
2	1	/api/user-access	{"role":"admin","teamId":null,"id":1,"revision":1}	2026-11-05 17:07:02
3	\N	local-import	{"source":"User-provided screenshots 1–4 of Weekly Task Allocation; manually transcribed","count":104,"complete":false,"coverage":"Visible employees in rows 4–39, 125–143, 147–181 and 186–205. Rows 40–123 are not shown. Only Nov 5, 2026 task cells are imported; other dates are not inferred. Devs labels the first unlabelled section. Blank emails and tasks remain blank."}	2026-11-05 17:07:46
4	1	/api/reorder	{"ids":[1,2,3,4,5,6,7,8,9,10,11,12,13,15,14,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104],"revision":3}	2026-11-05 17:20:03
5	1	/api/cells	{"cells":[{"memberId":21,"day":"2026-11-06","value":"AWS ECS - QA"}],"autoGroup":true,"revision":4,"moves":[]}	2026-11-05 17:20:13
6	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-06","value":"AWS ECS - QA"}],"autoGroup":true,"revision":5,"moves":[]}	2026-11-05 17:20:15
7	1	/api/member	{"name":"Rudhar Bajaj","email":"rudhar.bajaj@scalerailabs.com","teamId":1,"id":6,"revision":6}	2026-11-05 17:44:48
8	1	/api/cells	{"cells":[{"memberId":2,"day":"2026-11-03","value":"dfdsfdsfds"}],"autoGroup":true,"revision":7,"moves":[]}	2026-11-05 17:53:34
9	1	/api/cells	{"cells":[{"memberId":2,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":3,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":4,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":5,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":6,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":7,"day":"2026-11-03","value":"dfdsfdsfds"}],"autoGroup":true,"revision":8,"moves":[]}	2026-11-05 17:53:39
10	1	/api/cells	{"cells":[{"memberId":2,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":2,"day":"2026-11-04","value":"dfdsfdsfds"},{"memberId":3,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":3,"day":"2026-11-04","value":"dfdsfdsfds"},{"memberId":4,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":4,"day":"2026-11-04","value":"dfdsfdsfds"},{"memberId":5,"day":"2026-11-03","value":"dfdsfdsfds"},{"memberId":5,"day":"2026-11-04","value":"dfdsfdsfds"}],"autoGroup":true,"revision":9,"moves":[]}	2026-11-05 17:53:43
11	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-04","value":"dfdsfdsfds","priority":true}],"autoGroup":false,"revision":10,"moves":[]}	2026-11-05 18:01:05
12	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-04","value":"dfdsfdsfds","priority":false}],"autoGroup":false,"revision":11,"moves":[]}	2026-11-05 18:01:06
13	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-04","value":"dfdsfdsfds","priority":true}],"autoGroup":false,"revision":12,"moves":[]}	2026-11-05 18:01:08
14	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-04","value":"dfdsfdsfds","priority":true},{"memberId":5,"day":"2026-11-04","value":"dfdsfdsfds","priority":true},{"memberId":6,"day":"2026-11-04","value":"dfdsfdsfds","priority":true},{"memberId":7,"day":"2026-11-04","value":"dfdsfdsfds","priority":true}],"autoGroup":true,"revision":13,"moves":[]}	2026-11-05 18:01:10
15	1	/api/cells	{"cells":[{"memberId":7,"day":"2026-11-05","value":"Qlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik SenseQlik Sense"}],"autoGroup":true,"revision":14,"moves":[]}	2026-11-05 18:01:56
16	1	/api/member	{"name":"Sagar Kumar Giri","email":"","teamId":1,"id":2,"revision":15}	2026-11-05 18:04:44
17	1	/api/member-format	{"id":2,"bold":true,"revision":16}	2026-11-05 18:04:47
18	1	/api/member-format	{"id":2,"bold":false,"revision":17}	2026-11-05 18:04:48
19	1	/api/member-format	{"id":2,"bold":true,"revision":18}	2026-11-05 18:04:48
20	1	/api/member-format	{"id":3,"bold":true,"revision":19}	2026-11-05 18:04:51
21	1	admin-password-reset	{"email":"admin@localhost"}	2026-11-05 18:54:46
22	1	admin-login-update	{"email":"admin@scalerailabs.com"}	2026-11-05 18:55:31
23	1	/api/categories	{"name":"qwertyuio","revision":22}	2026-11-05 19:01:19
24	1	/api/members/move	{"ids":[4,5,3],"teamId":9,"revision":23}	2026-11-05 19:06:28
25	1	/api/members/move	{"ids":[9],"teamId":9,"revision":24}	2026-11-05 19:13:23
26	1	/api/member	{"name":"rghi","email":"harsh.ranjan@scalerailabs.com","teamId":1,"revision":25}	2026-11-05 19:13:35
27	1	/api/cells	{"cells":[{"memberId":4,"day":"2026-11-02","value":"","priority":true}],"autoGroup":false,"revision":26,"moves":[]}	2026-11-05 19:14:38
28	1	/api/member-format	{"id":8,"bold":true,"revision":27}	2026-11-05 19:21:49
29	1	/api/member-format	{"id":8,"bold":false,"revision":28}	2026-11-05 19:21:50
30	1	/api/member-format	{"id":8,"bold":true,"revision":29}	2026-11-05 19:21:50
31	1	/api/user-access	{"id":1,"role":"admin","revision":30}	2026-11-05 19:22:51
32	1	/api/cells	{"cells":[{"memberId":15,"day":"2026-11-03","value":""}],"autoGroup":true,"revision":31,"moves":[]}	2026-11-05 19:25:31
33	1	/api/cells	{"cells":[{"memberId":17,"day":"2026-11-03","value":"dfdsfdsfds"}],"autoGroup":true,"revision":32,"moves":[]}	2026-11-05 19:25:36
34	1	/api/cells	{"cells":[{"memberId":6,"day":"2026-11-16","value":"","priority":true}],"autoGroup":false,"revision":33,"moves":[]}	2026-11-22 12:39:39
35	1	/api/cells	{"cells":[{"memberId":6,"day":"2026-11-16","value":"","priority":false}],"autoGroup":false,"revision":34,"moves":[]}	2026-11-22 12:39:41
36	2	/api/member-profile	{"id":100,"designationId":"2","employmentType":null,"revision":35}	2026-11-22 13:42:00
37	2	/api/category-order	{"sections":["Devs","MultiRL","Evals","QA","Platform","Enterprise Data","Coding RL","qwertyuio"],"revision":36}	2026-11-22 13:54:22
38	2	/api/category-order	{"sections":["Devs","MultiRL","Evals","Platform","QA","Enterprise Data","Coding RL","qwertyuio"],"revision":37}	2026-11-22 13:54:25
39	2	/api/categories/pin	{"name":"Enterprise Data","pinned":true,"revision":38}	2026-11-22 13:57:17
40	2	/api/category-order	{"sections":["Devs","Enterprise Data","MultiRL","Evals","Platform","QA","Coding RL","qwertyuio"],"revision":39}	2026-11-22 13:57:53
41	2	/api/category-order	{"sections":["Devs","MultiRL","Evals","Platform","Enterprise Data","QA","Coding RL","qwertyuio"],"revision":40}	2026-11-22 13:57:56
42	2	/api/category-order	{"sections":["Devs","MultiRL","Evals","Platform","QA","Coding RL","qwertyuio","Enterprise Data"],"revision":41}	2026-11-22 13:57:58
43	2	/api/category-order	{"sections":["Devs","Enterprise Data","MultiRL","Evals","Platform","QA","Coding RL","qwertyuio"],"revision":42}	2026-11-22 13:58:00
44	2	/api/category-order	{"sections":["Enterprise Data","MultiRL","Evals","Platform","Devs","QA","Coding RL","qwertyuio"],"revision":43}	2026-11-22 13:58:01
45	2	/api/categories/pin	{"name":"Enterprise Data","pinned":false,"revision":44}	2026-11-22 13:58:09
46	2	/api/categories/rename	{"name":"Enterprise Data","newName":"Enterprise Data","revision":45}	2026-11-22 13:58:13
47	2	/api/categories/delete	{"name":"Enterprise Data","moveTo":1,"revision":46,"result":{"moved":7,"removed":0}}	2026-11-22 13:58:29
48	2	/api/member-profile	{"id":100,"designationId":"2","employmentType":"full_time","revision":47}	2026-11-22 14:02:07
49	2	/api/member-profile	{"id":24,"designationId":null,"employmentType":"full_time","revision":48}	2026-11-22 14:02:10
50	2	/api/member-profile	{"id":36,"designationId":null,"employmentType":"full_time","revision":49}	2026-11-22 14:02:12
51	2	/api/member-profile	{"id":93,"designationId":null,"employmentType":"intern","revision":50}	2026-11-22 14:02:15
52	2	/api/member-format	{"id":6,"bold":true,"revision":51}	2026-11-22 14:35:06
53	2	/api/member-format	{"id":6,"bold":false,"revision":52}	2026-11-22 14:35:06
54	2	/api/cells	{"cells":[{"memberId":1,"day":"2026-11-18","value":"","priority":false},{"memberId":2,"day":"2026-11-18","value":"","priority":false}],"autoGroup":true,"revision":53,"moves":[]}	2026-11-22 14:59:35
55	2	/api/cells	{"cells":[{"memberId":12,"day":"2026-11-18","value":"","priority":true}],"autoGroup":false,"revision":54,"moves":[]}	2026-11-22 14:59:36
56	2	/api/cells	{"cells":[{"memberId":7,"day":"2026-11-18","value":"","priority":true},{"memberId":8,"day":"2026-11-18","value":"","priority":true},{"memberId":10,"day":"2026-11-18","value":"","priority":true},{"memberId":11,"day":"2026-11-18","value":"","priority":true},{"memberId":12,"day":"2026-11-18","value":"","priority":true}],"autoGroup":true,"revision":55,"moves":[]}	2026-11-22 14:59:41
57	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-18","value":"","priority":true},{"memberId":10,"day":"2026-11-19","value":"","priority":true},{"memberId":10,"day":"2026-11-20","value":"","priority":true},{"memberId":11,"day":"2026-11-18","value":"","priority":true},{"memberId":11,"day":"2026-11-19","value":"","priority":true},{"memberId":11,"day":"2026-11-20","value":"","priority":true},{"memberId":12,"day":"2026-11-18","value":"","priority":true},{"memberId":12,"day":"2026-11-19","value":"","priority":true},{"memberId":12,"day":"2026-11-20","value":"","priority":true}],"autoGroup":true,"revision":56,"moves":[]}	2026-11-22 14:59:47
58	2	/api/categories/delete	{"name":"qwertyuio","moveTo":1,"revision":57,"result":{"moved":4,"removed":0}}	2026-11-22 14:59:55
59	2	/api/cells	{"cells":[{"memberId":7,"day":"2026-11-18","value":"","priority":false}],"autoGroup":false,"revision":58,"moves":[]}	2026-11-22 15:01:56
60	2	/api/cells	{"cells":[{"memberId":8,"day":"2026-11-18","value":"","priority":false}],"autoGroup":false,"revision":59,"moves":[]}	2026-11-22 15:01:56
61	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-18","value":"","priority":false}],"autoGroup":false,"revision":60,"moves":[]}	2026-11-22 15:01:57
62	2	/api/cells	{"cells":[{"memberId":11,"day":"2026-11-18","value":"","priority":false}],"autoGroup":false,"revision":61,"moves":[]}	2026-11-22 15:01:58
63	2	/api/cells	{"cells":[{"memberId":12,"day":"2026-11-18","value":"","priority":false}],"autoGroup":false,"revision":62,"moves":[]}	2026-11-22 15:01:58
64	2	/api/cells	{"cells":[{"memberId":12,"day":"2026-11-19","value":"","priority":false}],"autoGroup":false,"revision":63,"moves":[]}	2026-11-22 15:01:59
65	2	/api/cells	{"cells":[{"memberId":11,"day":"2026-11-19","value":"","priority":false}],"autoGroup":false,"revision":64,"moves":[]}	2026-11-22 15:02:00
66	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-20","value":"","priority":false}],"autoGroup":false,"revision":65,"moves":[]}	2026-11-22 15:02:02
67	2	/api/cells	{"cells":[{"memberId":11,"day":"2026-11-20","value":"","priority":false}],"autoGroup":false,"revision":66,"moves":[]}	2026-11-22 15:02:03
68	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd"}],"autoGroup":true,"revision":67,"moves":[]}	2026-11-22 17:44:19
69	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false}],"autoGroup":false,"revision":68,"moves":[]}	2026-11-22 17:44:48
70	2	/api/cells	{"cells":[{"memberId":10,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false},{"memberId":11,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false},{"memberId":12,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false},{"memberId":13,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false},{"memberId":15,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false},{"memberId":14,"day":"2026-11-19","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd","priority":false}],"autoGroup":true,"revision":69,"moves":[]}	2026-11-22 17:44:50
71	2	/api/cells	{"cells":[{"memberId":7,"day":"2026-11-19","value":""}],"autoGroup":true,"revision":70,"moves":[]}	2026-11-22 17:44:57
72	2	/api/cells	{"cells":[{"memberId":12,"day":"2026-11-20","value":"","priority":false}],"autoGroup":false,"revision":71,"moves":[]}	2026-11-22 17:46:30
73	2	/api/member	{"name":"Swyam Yadav","email":"Swyam.Yadav@scalerailabs.com","teamId":1,"designationId":"","employmentType":"","joinedOn":"2026-11-22","id":10,"revision":72}	2026-11-22 17:46:45
74	2	/api/reorder	{"ids":[1,2,6,7,8,10,12,13,15,14,16,17,18,11,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,99,100,101,102,103,104,105,92,93,94,95,96,97,98,4,5,3,9],"revision":73}	2026-11-22 17:48:04
75	2	/api/reorder	{"ids":[1,2,6,7,8,10,12,13,14,16,17,18,11,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,15,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,99,100,101,102,103,104,105,92,93,94,95,96,97,98,4,5,3,9],"revision":74}	2026-11-22 17:48:07
76	2	/api/cells	{"cells":[{"memberId":16,"day":"2026-11-20","value":"","priority":true}],"autoGroup":false,"revision":75,"moves":[]}	2026-11-22 17:48:21
77	2	/api/cells	{"cells":[{"memberId":18,"day":"2026-11-21","value":"","priority":true}],"autoGroup":false,"revision":76,"moves":[]}	2026-11-22 17:48:56
78	2	/api/cells	{"cells":[{"memberId":13,"day":"2026-11-20","value":"oihjiofhihaihiosahiohfaihh/asfjiajfas/safdsafdsa/dsfasdfasd/fsadfsd"}],"autoGroup":true,"revision":77,"moves":[]}	2026-11-22 17:50:08
79	2	/api/cells	{"cells":[{"memberId":18,"day":"2026-11-20","value":"sdasjifdj"}],"autoGroup":true,"revision":78,"moves":[]}	2026-11-22 17:50:12
80	2	/api/cells	{"cells":[{"memberId":16,"day":"2026-11-21","value":"leave"}],"autoGroup":true,"revision":79,"moves":[]}	2026-11-22 17:50:31
81	2	/api/cells	{"cells":[{"memberId":17,"day":"2026-11-21","value":"LeaVE"}],"autoGroup":true,"revision":80,"moves":[]}	2026-11-22 17:50:36
82	2	/api/cells	{"cells":[{"memberId":16,"day":"2026-11-21","value":"leave","priority":false},{"memberId":16,"day":"2026-11-22","value":"leave","priority":false}],"autoGroup":true,"revision":81,"moves":[]}	2026-11-22 17:50:41
83	2	/api/cells	{"cells":[{"memberId":16,"day":"2026-11-22","value":"leave","priority":false},{"memberId":16,"day":"2026-11-23","value":"leave","priority":false},{"memberId":16,"day":"2026-11-24","value":"leave","priority":false},{"memberId":16,"day":"2026-11-25","value":"leave","priority":false}],"autoGroup":true,"revision":82,"moves":[]}	2026-11-22 17:53:04
84	2	/api/categories	{"name":"asdas","revision":83}	2026-11-22 18:17:16
85	2	/api/categories/delete	{"name":"asdas","moveTo":null,"revision":84,"result":{"moved":0,"removed":0}}	2026-11-22 18:17:25
86	2	/api/member	{"name":"Harsh Ranjan","email":"harsh.ranjan@scalerailabs.com","teamId":1,"designationId":"","employmentType":"","joinedOn":"2026-11-22","access":"admin","revision":85}	2026-11-22 18:19:04
87	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-22","value":"hehe you got a job"}],"autoGroup":false,"revision":86,"moves":[]}	2026-11-22 18:19:27
88	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-22","value":"there is a chnage again"}],"autoGroup":false,"revision":87,"moves":[]}	2026-11-22 18:24:23
89	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-22","value":"Final check "}],"autoGroup":false,"revision":88,"moves":[]}	2026-11-22 18:26:45
90	2	/api/member	{"name":"Harsh Ranjan","email":"harsh.ranjan@scalerailabs.com","teamId":1,"designationId":"","employmentType":"","joinedOn":"2026-11-12","id":107,"revision":89}	2026-11-22 18:27:19
91	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-16","value":"crazyyyy"}],"autoGroup":false,"revision":90,"moves":[]}	2026-11-22 18:27:29
92	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-17","value":"Crazyyyy"}],"autoGroup":false,"revision":91,"moves":[]}	2026-11-22 18:27:52
93	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-17","value":"Crazyyyy","priority":false},{"memberId":107,"day":"2026-11-18","value":"Crazyyyy","priority":false}],"autoGroup":false,"revision":92,"moves":[]}	2026-11-22 18:31:01
94	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-19","value":"sssss"}],"autoGroup":false,"revision":93,"moves":[]}	2026-11-22 18:31:11
95	2	/api/settings/slack	{"mode":"command","revision":94}	2026-11-22 18:33:06
96	2	/api/settings/slack	{"mode":"immediate","revision":95}	2026-11-22 18:33:06
97	2	/api/settings/slack	{"mode":"command","revision":96}	2026-11-22 18:33:32
98	2	/api/settings/slack	{"mode":"immediate","revision":97}	2026-11-22 18:33:34
99	2	/api/settings/slack	{"mode":"command","revision":98}	2026-11-22 18:33:34
100	2	/api/settings/slack	{"mode":"immediate","revision":99}	2026-11-22 18:33:35
101	2	/api/settings/slack	{"mode":"command","revision":100}	2026-11-22 18:33:37
102	2	/api/settings/slack	{"mode":"immediate","revision":101}	2026-11-22 18:34:04
103	2	/api/settings/slack	{"mode":"command","revision":102}	2026-11-22 18:34:05
104	2	/api/settings/slack	{"mode":"immediate","revision":103}	2026-11-22 18:34:06
105	2	/api/settings/slack	{"mode":"command","revision":104}	2026-11-22 18:34:19
106	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-23","value":"dijbsajdbuash"}],"autoGroup":false,"revision":105,"moves":[]}	2026-11-22 18:34:27
107	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-24","value":"dfdsfdsfds","priority":false},{"memberId":107,"day":"2026-11-25","value":"dfdsfdsfds","priority":false},{"memberId":107,"day":"2026-11-26","value":"dfdsfdsfds","priority":false}],"autoGroup":false,"revision":106,"moves":[]}	2026-11-22 18:34:35
108	2	/api/notifications/release	{"action":"send","ids":["346b60f5-a1ce-4a3f-9991-1e3a1d558c5b","c7084979-2446-4bbc-a5c1-ba207c537c74"],"revision":107}	2026-11-22 18:34:41
109	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-27","value":"dasdsa"}],"autoGroup":false,"revision":108,"moves":[]}	2026-11-22 18:34:54
110	2	/api/notifications/release	{"action":"ignore","ids":["5a2c1754-a1ab-4850-bd64-1b448f334c88"],"revision":109}	2026-11-22 18:34:56
111	2	/api/settings	{"colors":{"leave":"#ff0000"},"revision":110}	2026-11-22 18:41:37
112	2	/api/settings	{"colors":{"priority":"#00ff91"},"revision":111}	2026-11-22 18:41:42
113	2	/api/settings	{"colors":{"empty":"#1378fb"},"revision":112}	2026-11-22 18:41:48
114	2	/api/settings	{"showWeekends":false,"revision":113}	2026-11-22 18:42:50
115	2	/api/settings	{"showWeekends":true,"revision":114}	2026-11-22 18:42:50
116	2	/api/settings	{"groupByDefault":true,"revision":115}	2026-11-22 18:42:53
117	2	/api/settings	{"groupByDefault":false,"revision":116}	2026-11-22 18:42:54
118	2	/api/settings	{"colors":{"priority":""},"revision":117}	2026-11-22 18:54:31
119	2	/api/settings	{"colors":{"leave":""},"revision":118}	2026-11-22 18:54:32
120	2	/api/settings	{"colors":{"empty":""},"revision":119}	2026-11-22 18:54:33
121	2	/api/settings	{"groupByDefault":true,"revision":120}	2026-11-22 18:54:47
122	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-28","value":"lkm"}],"autoGroup":false,"revision":121,"moves":[]}	2026-11-22 18:54:54
123	2	/api/notifications/release	{"action":"ignore","ids":["366fc74d-5e5e-4f0b-92ad-d800fd48b7dc"],"revision":122}	2026-11-22 18:55:00
124	2	/api/settings	{"showWeekends":false,"revision":123}	2026-11-22 18:55:09
125	2	/api/settings	{"showTaskCount":true,"revision":124}	2026-11-22 19:38:07
126	2	/api/settings	{"showTaskCount":false,"revision":125}	2026-11-22 19:38:08
127	2	/api/settings	{"highlightToday":true,"revision":126}	2026-11-22 19:38:09
128	2	/api/settings	{"showTaskCount":true,"revision":127}	2026-11-22 19:38:09
129	2	/api/settings	{"lockPastWeeks":true,"revision":128}	2026-11-22 19:38:18
130	2	/api/settings	{"priorityNeedsTask":true,"revision":129}	2026-11-22 19:38:21
131	2	/api/settings	{"quietHours":{"enabled":true},"revision":130}	2026-11-22 19:38:48
132	2	/api/settings	{"notifyCleared":false,"revision":131}	2026-11-22 19:39:16
133	2	/api/settings	{"showWeekends":true,"revision":132}	2026-11-22 20:17:35
134	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-28","value":"lkm nnn oiniknji / oiniojij"}],"autoGroup":false,"revision":133,"moves":[]}	2026-11-23 10:15:58
135	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-23","value":"dijbsajdbuash","priority":true}],"autoGroup":false,"revision":134,"moves":[]}	2026-11-23 10:16:04
136	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-23","value":"dijbsajdbuash","priority":false}],"autoGroup":false,"revision":135,"moves":[]}	2026-11-23 10:16:05
137	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-23","value":"dijbsajdbuash jnjon onioj / onion"}],"autoGroup":false,"revision":136,"moves":[]}	2026-11-23 10:16:11
138	2	/api/notifications/release	{"action":"send","ids":["27ba2b7b-048c-4c09-9858-2f319813e178","4a6fd5b2-c589-45cd-980c-e60bfa304f97","d72b8b89-8024-4f92-8630-dd957739ebc9","10c96318-ded5-4733-8482-6e6b71fc32ab"],"revision":137}	2026-11-23 10:16:18
139	2	/api/settings	{"colors":{"priority":"#0084ff"},"revision":138}	2026-11-23 11:00:49
140	2	/api/cells	{"cells":[{"memberId":107,"day":"2026-11-24","value":"dasdsa"}],"autoGroup":false,"revision":139,"moves":[]}	2026-11-23 17:21:01
141	2	/api/member	{"name":"Akshat Kushwaha","email":"akshat.kushwaha@scalerailabs.com","teamId":1,"access":"admin","revision":140}	2026-11-23 17:31:55
\.

COPY "meta" ("key", "value") FROM stdin;
designationsSeeded	1
employmentTypesSeeded	1
revision	141
slackHoldForCommand	1
\.

COPY "workspace_settings" ("key", "value") FROM stdin;
colors	{"empty": "", "leave": "", "locked": "", "assigned": "", "priority": "#0084ff"}
groupByDefault	true
highlightToday	true
lockPastWeeks	true
notifyCleared	false
priorityNeedsTask	true
quietHours	{"end": "19:00", "start": "09:00", "enabled": true}
showTaskCount	true
showWeekends	true
\.

SELECT setval(pg_get_serial_sequence('audit', 'id'), COALESCE((SELECT MAX("id") FROM "audit"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('designations', 'id'), COALESCE((SELECT MAX("id") FROM "designations"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('members', 'id'), COALESCE((SELECT MAX("id") FROM "members"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('notifications', 'seq'), COALESCE((SELECT MAX("seq") FROM "notifications"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('teams', 'id'), COALESCE((SELECT MAX("id") FROM "teams"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX("id") FROM "users"), 0) + 1, false);
COMMIT;
