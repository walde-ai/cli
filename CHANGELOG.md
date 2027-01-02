# Changelog

## [0.14.0](https://github.com/accelerates-it/walde/compare/v0.13.0...v0.14.0) (2027-01-02)


### Features

* **api,cdk,em,sdk,cli,ux,hub,billing:** a business connects its own WhatsApp number and gives it to a stage ([#2087](https://github.com/accelerates-it/walde/issues/2087)) ([#2309](https://github.com/accelerates-it/walde/issues/2309)) ([c999aaa](https://github.com/accelerates-it/walde/commit/c999aaa6bfc216f4704e17d61a91b250acadde69))
* **api,cdk,sdk,cli,hub,docs,skills,qa:** a push sends its WhatsApp templates to Meta, and the hub and the CLI show what Meta said ([#2088](https://github.com/accelerates-it/walde/issues/2088), 3 of 3) ([#2439](https://github.com/accelerates-it/walde/issues/2439)) ([f951e35](https://github.com/accelerates-it/walde/commit/f951e35889d252487cf8cbc7fc771661dcbc8bae))
* **api,sdk,billing,workflows,cases,cdk,docs:** the workflows of a site, their versions, runs and costs are read through one API ([#2098](https://github.com/accelerates-it/walde/issues/2098)) ([#2410](https://github.com/accelerates-it/walde/issues/2410)) ([d549b60](https://github.com/accelerates-it/walde/commit/d549b600c49bc8e9287be8c215ba7c3891184b41))
* **api,sdk,cli,cdk,docs,qa:** the owner of an account sets the default agent of a linked phone ([#2491](https://github.com/accelerates-it/walde/issues/2491)) ([#2545](https://github.com/accelerates-it/walde/issues/2545)) ([5acbedc](https://github.com/accelerates-it/walde/commit/5acbedc9a403ca62949b0ea24d81f04ff342bed5))
* **api,sdk,cli,hub,ux,cdk,docs,qa:** the owner of an account invites, changes and removes members ([#2099](https://github.com/accelerates-it/walde/issues/2099)) ([#2578](https://github.com/accelerates-it/walde/issues/2578)) ([bde6e57](https://github.com/accelerates-it/walde/commit/bde6e573d3309c9f502ae2fbf9dfd3bf4f08e354))
* **api,sdk,hub,cli,docs,qa:** the hub and `walde member` say that roles and permissions do not apply yet ([#2099](https://github.com/accelerates-it/walde/issues/2099)) ([#2645](https://github.com/accelerates-it/walde/issues/2645)) ([ae1e315](https://github.com/accelerates-it/walde/commit/ae1e3156fe2fe84f6371de5f623d6a71c158a75d))
* **sdk,api,cdk,billing,contracts,docs:** a task calls Stripe with Stripe's own client ([#2090](https://github.com/accelerates-it/walde/issues/2090), 2 of 5) ([#2511](https://github.com/accelerates-it/walde/issues/2511)) ([1278e50](https://github.com/accelerates-it/walde/commit/1278e5082bc45e0eb2724d3dcb180e108c11607a))
* **sdk,api,cli,cdk,docs:** a task receives the messages of a business's own WhatsApp number and answers them ([#2088](https://github.com/accelerates-it/walde/issues/2088), 1 of 3) ([#2420](https://github.com/accelerates-it/walde/issues/2420)) ([250c988](https://github.com/accelerates-it/walde/commit/250c9884f78edeb9f0f8a0206bcbdb000c9387fc))
* **sdk,api,cli,cdk,skills,docs:** the code of a site knows the address of its stage ([#2090](https://github.com/accelerates-it/walde/issues/2090), 1 of 5) ([#2510](https://github.com/accelerates-it/walde/issues/2510)) ([5f7bb44](https://github.com/accelerates-it/walde/commit/5f7bb44bff76d1305eb41674ff1847e77fbcc586))
* **sdk,api,cli,cdk,tools,docs:** a container of a pool holds 10 runs by default, each run gets at least 170 MB, and Beta takes pools ([#2209](https://github.com/accelerates-it/walde/issues/2209)) ([#2414](https://github.com/accelerates-it/walde/issues/2414)) ([731581f](https://github.com/accelerates-it/walde/commit/731581f75e925094528e36214f6e93e7034e1750))
* **sdk,api,cli,docs:** a task can subscribe to the WhatsApp message and status events ([#2088](https://github.com/accelerates-it/walde/issues/2088)) ([#2299](https://github.com/accelerates-it/walde/issues/2299)) ([2416f3e](https://github.com/accelerates-it/walde/commit/2416f3e6be0d71024739d3184fb84afeb23b14eb))
* **sdk,api,cli,docs:** WhatsApp templates in a project's code, in the deploy manifest 2027-01-11 ([#2088](https://github.com/accelerates-it/walde/issues/2088)) ([#2305](https://github.com/accelerates-it/walde/issues/2305)) ([5dfed53](https://github.com/accelerates-it/walde/commit/5dfed53f2e4380d1e190bf2eef6c726a7ba1be8b))
* **sdk,cli,api,cdk,agent-harness,docs:** a user of a user pool talks with an agent on WhatsApp and Telegram ([#2567](https://github.com/accelerates-it/walde/issues/2567)) ([#2591](https://github.com/accelerates-it/walde/issues/2591)) ([0599fc0](https://github.com/accelerates-it/walde/commit/0599fc016ee71ed3b8aaa3b8ddd3d649d6fa3583))
* **sdk,cli,api,em-api,cdk,docs:** a stage uses a Stripe account, in the SDK and the command line ([#2089](https://github.com/accelerates-it/walde/issues/2089), 2 of 3) ([#2462](https://github.com/accelerates-it/walde/issues/2462)) ([ea19510](https://github.com/accelerates-it/walde/commit/ea19510da0d5afe878a5e098e0bc03c0980b6654))
* **sdk,cli,contracts,docs:** walde dev calls Stripe with a test key and brings its events ([#2090](https://github.com/accelerates-it/walde/issues/2090), 4 of 5) ([#2518](https://github.com/accelerates-it/walde/issues/2518)) ([e3839f8](https://github.com/accelerates-it/walde/commit/e3839f8799b0ea39eb5ade775271678618f52085))


### Bug Fixes

* **api,sdk,cli,docs:** a project's first deploy never replaces what was already pushed to its site ([#2160](https://github.com/accelerates-it/walde/issues/2160)) ([#2298](https://github.com/accelerates-it/walde/issues/2298)) ([f5660a4](https://github.com/accelerates-it/walde/commit/f5660a4be7755adb4e62513bd758b6ad79762f21))
* **api,sdk,cli,hub,docs,qa:** the list of linked accounts names no agent of a project that the caller may not see ([#2534](https://github.com/accelerates-it/walde/issues/2534)) ([#2547](https://github.com/accelerates-it/walde/issues/2547)) ([ab858d1](https://github.com/accelerates-it/walde/commit/ab858d1ea0c8c3b7e698214bb6a4160cf7e0f66d))
* **cli,sdk,docs:** the walde CLI says which address a stage uses, and why it has no token ([#2612](https://github.com/accelerates-it/walde/issues/2612), [#2613](https://github.com/accelerates-it/walde/issues/2613), [#2616](https://github.com/accelerates-it/walde/issues/2616), [#2617](https://github.com/accelerates-it/walde/issues/2617)) ([#2646](https://github.com/accelerates-it/walde/issues/2646)) ([97e1d63](https://github.com/accelerates-it/walde/commit/97e1d63e0b685d705863b33d18eda26190be6f9e))
* **cli,sdk,docs:** walde credentials refresh says when a new sign-in is needed, and a wait notices that the site was deleted ([#2619](https://github.com/accelerates-it/walde/issues/2619)) ([#2649](https://github.com/accelerates-it/walde/issues/2649)) ([ce3049d](https://github.com/accelerates-it/walde/commit/ce3049d4e496bf1e461a33f6373b5bff3980f2dc))
* locked installs, licence notices, own fonts in the hubs, clearer deploy failures, steadier tests ([#2485](https://github.com/accelerates-it/walde/issues/2485)) ([3d6dcf1](https://github.com/accelerates-it/walde/commit/3d6dcf15693cf74e7ba971f5105b1c67fd607492)), closes [#2136](https://github.com/accelerates-it/walde/issues/2136) [#2170](https://github.com/accelerates-it/walde/issues/2170) [#2324](https://github.com/accelerates-it/walde/issues/2324) [#2337](https://github.com/accelerates-it/walde/issues/2337) [#2471](https://github.com/accelerates-it/walde/issues/2471) [#2473](https://github.com/accelerates-it/walde/issues/2473)
* **sdk,cli,api,cdk,docs:** a first deploy replaces the starter an earlier one left, finds its first task before it starts another, and records one that has stopped ([#2311](https://github.com/accelerates-it/walde/issues/2311)) ([#2389](https://github.com/accelerates-it/walde/issues/2389)) ([0bf26c2](https://github.com/accelerates-it/walde/commit/0bf26c2389285606b571e4458f3139630346fea9))
* **sdk,cli,docs:** a push publishes the whole built folder, and fails and names the files that did not arrive ([#2300](https://github.com/accelerates-it/walde/issues/2300), [#2314](https://github.com/accelerates-it/walde/issues/2314)) ([#2310](https://github.com/accelerates-it/walde/issues/2310)) ([88a0ed4](https://github.com/accelerates-it/walde/commit/88a0ed4665c1d3ab059aa9d36fc68cf326129e0b))
* **sdk,cli,skills,docs:** a link in the built UI folder is judged by its target, so none publishes a private file or one from outside the workspace ([#2329](https://github.com/accelerates-it/walde/issues/2329)) ([#2373](https://github.com/accelerates-it/walde/issues/2373)) ([d9cf022](https://github.com/accelerates-it/walde/commit/d9cf02283c36c5b03346889fcebca7fa089b3496))

## [0.13.0](https://github.com/accelerates-it/walde/compare/v0.12.1...v0.13.0) (2026-12-28)


### Features

* **agent-harness,agent-host,sdk,api,gateway:** one composition for every agent, and what its model can do ([#2257](https://github.com/accelerates-it/walde/issues/2257)) ([#2291](https://github.com/accelerates-it/walde/issues/2291)) ([1ed3c15](https://github.com/accelerates-it/walde/commit/1ed3c15f0a2423cf6673c17790d6600c4e82fe8f))

## [0.12.1](https://github.com/accelerates-it/walde/compare/v0.12.0...v0.12.1) (2026-12-27)


### Bug Fixes

* **api,cdk,hub,docs:** event names can change, a deleted project takes its history along, an English start box, missed starts reach the team, and the stream of chat-sessions ([#2210](https://github.com/accelerates-it/walde/issues/2210)) ([0e580ff](https://github.com/accelerates-it/walde/commit/0e580ff9e7c9fe14a87655a08b97e984274b161b))
* **cli,sdk,skills,docs,pipeline:** the examples use an invented company, and Alpha's leak guard allows the proof tenant ([#2211](https://github.com/accelerates-it/walde/issues/2211), [#2208](https://github.com/accelerates-it/walde/issues/2208)) ([#2232](https://github.com/accelerates-it/walde/issues/2232)) ([bd12ad5](https://github.com/accelerates-it/walde/commit/bd12ad5ef5eeda11b67e0c8147c612b09c2d12e4))
* **cli,sdk,vue,ws-protocol,tools,docs:** no public package ships tests, and a check refuses the name of a known customer ([#2211](https://github.com/accelerates-it/walde/issues/2211)) ([#2292](https://github.com/accelerates-it/walde/issues/2292)) ([ea06cef](https://github.com/accelerates-it/walde/commit/ea06cefe06d191c7a916a35770a966ff2585239b))

## [0.12.0](https://github.com/accelerates-it/walde/compare/v0.11.0...v0.12.0) (2026-12-26)


### Features

* **sdk,api,cdk,cli,workflows,cases,docs:** container jobs, connectors, agent definitions, workflow definitions and case categories ([#2024](https://github.com/accelerates-it/walde/issues/2024), [#2033](https://github.com/accelerates-it/walde/issues/2033), [#2048](https://github.com/accelerates-it/walde/issues/2048), [#2049](https://github.com/accelerates-it/walde/issues/2049), [#2051](https://github.com/accelerates-it/walde/issues/2051) to [#2053](https://github.com/accelerates-it/walde/issues/2053), [#2068](https://github.com/accelerates-it/walde/issues/2068), [#2069](https://github.com/accelerates-it/walde/issues/2069)) ([#2114](https://github.com/accelerates-it/walde/issues/2114)) ([91957c2](https://github.com/accelerates-it/walde/commit/91957c286498944123a34b19ee1e57f9427c3baf))
* **sdk,api,cdk,cli,workflows,cases,hub,docs:** the workflow engine, a tenant's own agents, connector permissions and the case API ([#2025](https://github.com/accelerates-it/walde/issues/2025) to [#2029](https://github.com/accelerates-it/walde/issues/2029), [#2034](https://github.com/accelerates-it/walde/issues/2034) to [#2041](https://github.com/accelerates-it/walde/issues/2041), [#2046](https://github.com/accelerates-it/walde/issues/2046), [#2048](https://github.com/accelerates-it/walde/issues/2048), [#2050](https://github.com/accelerates-it/walde/issues/2050), [#2053](https://github.com/accelerates-it/walde/issues/2053) to [#2058](https://github.com/accelerates-it/walde/issues/2058), [#2060](https://github.com/accelerates-it/walde/issues/2060), [#2072](https://github.com/accelerates-it/walde/issues/2072), [#2073](https://github.com/accelerates-it/walde/issues/2073)) ([#2143](https://github.com/accelerates-it/walde/issues/2143)) ([8e35700](https://github.com/accelerates-it/walde/commit/8e357007701b08ed7e1b9110809b99ade8d20b93))
* **workflows,cases,agents,api,cdk,ws-protocol,sdk,hub,cli,em,docs:** a person starts a workflow in the hub and corrects a running request on the phone, a case shows its questions, a conversation shows to its own person alone, and the logs of a deleted site go with it ([#2061](https://github.com/accelerates-it/walde/issues/2061), [#2072](https://github.com/accelerates-it/walde/issues/2072), [#2076](https://github.com/accelerates-it/walde/issues/2076), [#2126](https://github.com/accelerates-it/walde/issues/2126), [#2150](https://github.com/accelerates-it/walde/issues/2150), [#2162](https://github.com/accelerates-it/walde/issues/2162), [#2171](https://github.com/accelerates-it/walde/issues/2171), [#2173](https://github.com/accelerates-it/walde/issues/2173), [#2174](https://github.com/accelerates-it/walde/issues/2174), [#2177](https://github.com/accelerates-it/walde/issues/2177)) ([#2184](https://github.com/accelerates-it/walde/issues/2184)) ([57c40d4](https://github.com/accelerates-it/walde/commit/57c40d4a41b13e134d6811e6eabef16debd19064))
* **workflows,cases,sdk,api,cdk,hub,cli,em,docs:** people answer a workflow, runs can be paused and restored, and the page of a case ([#2061](https://github.com/accelerates-it/walde/issues/2061), [#2062](https://github.com/accelerates-it/walde/issues/2062), [#2076](https://github.com/accelerates-it/walde/issues/2076), [#2074](https://github.com/accelerates-it/walde/issues/2074), [#2077](https://github.com/accelerates-it/walde/issues/2077), [#2065](https://github.com/accelerates-it/walde/issues/2065), [#2119](https://github.com/accelerates-it/walde/issues/2119)) ([#2163](https://github.com/accelerates-it/walde/issues/2163)) ([008b91d](https://github.com/accelerates-it/walde/commit/008b91da172f84b32767abc04f34654e6be0ac21))
* **workflows,cases,sdk,api,cdk,hub,cli,em,docs:** Walde's agent starts a workflow for a person, versions can be blocked, cases can be deleted, and `walde dev` runs workflows ([#2063](https://github.com/accelerates-it/walde/issues/2063), [#2064](https://github.com/accelerates-it/walde/issues/2064), [#2065](https://github.com/accelerates-it/walde/issues/2065), [#2066](https://github.com/accelerates-it/walde/issues/2066), [#2074](https://github.com/accelerates-it/walde/issues/2074), [#2076](https://github.com/accelerates-it/walde/issues/2076), [#2077](https://github.com/accelerates-it/walde/issues/2077), [#2118](https://github.com/accelerates-it/walde/issues/2118), [#2126](https://github.com/accelerates-it/walde/issues/2126), [#2128](https://github.com/accelerates-it/walde/issues/2128), [#2161](https://github.com/accelerates-it/walde/issues/2161)) ([#2172](https://github.com/accelerates-it/walde/issues/2172)) ([f829bf3](https://github.com/accelerates-it/walde/commit/f829bf3cfcd6fccd0d96f9dae9c9f54dd1d82dfe))
* **workflows,sdk,api,cdk,hub,cli,docs:** steps that wait, newer versions for running runs, posts to a case, and the list of cases ([#2059](https://github.com/accelerates-it/walde/issues/2059), [#2063](https://github.com/accelerates-it/walde/issues/2063), [#2071](https://github.com/accelerates-it/walde/issues/2071), [#2075](https://github.com/accelerates-it/walde/issues/2075), [#2127](https://github.com/accelerates-it/walde/issues/2127), [#2056](https://github.com/accelerates-it/walde/issues/2056), [#2062](https://github.com/accelerates-it/walde/issues/2062), [#2060](https://github.com/accelerates-it/walde/issues/2060)) ([#2147](https://github.com/accelerates-it/walde/issues/2147)) ([9929f54](https://github.com/accelerates-it/walde/commit/9929f54451e72624bf39dd84def1154262d84fc4))

## [0.11.0](https://github.com/accelerates-it/walde/compare/v0.10.0...v0.11.0) (2026-12-24)


### Features

* **sdk,api,cdk,cli,billing,hub,cases,docs:** the runtime, cost and case groundwork of agentic workflows ([#2021](https://github.com/accelerates-it/walde/issues/2021) to [#2023](https://github.com/accelerates-it/walde/issues/2023), [#2031](https://github.com/accelerates-it/walde/issues/2031), [#2032](https://github.com/accelerates-it/walde/issues/2032), [#2042](https://github.com/accelerates-it/walde/issues/2042) to [#2047](https://github.com/accelerates-it/walde/issues/2047), [#2067](https://github.com/accelerates-it/walde/issues/2067), [#2068](https://github.com/accelerates-it/walde/issues/2068), [#2070](https://github.com/accelerates-it/walde/issues/2070), [#2078](https://github.com/accelerates-it/walde/issues/2078)) ([#2101](https://github.com/accelerates-it/walde/issues/2101)) ([6fb0d2f](https://github.com/accelerates-it/walde/commit/6fb0d2f9c52571d69f8db5ca9528e8147b145a07))
* **sdk,api,cdk,cli,vue,billing,docs:** a page receives a site's messages live through feeds ([#1963](https://github.com/accelerates-it/walde/issues/1963), [#1964](https://github.com/accelerates-it/walde/issues/1964), [#1965](https://github.com/accelerates-it/walde/issues/1965)) ([#2086](https://github.com/accelerates-it/walde/issues/2086)) ([6a3890e](https://github.com/accelerates-it/walde/commit/6a3890ea72f7c4f3bb103c630df897c291823c92))

## [0.10.0](https://github.com/accelerates-it/walde/compare/v0.9.1...v0.10.0) (2026-12-23)


### Features

* GitHub integration (2/2): GitHub sync ([#1952](https://github.com/accelerates-it/walde/issues/1952)) ([8203bae](https://github.com/accelerates-it/walde/commit/8203bae8443ab4001bc4164577f3efda9f783f6b))
* **hub,ux,api,sdk:** hub UX — shared components, navigation, Inbox and Needs you ([#1996](https://github.com/accelerates-it/walde/issues/1996)) ([f956719](https://github.com/accelerates-it/walde/commit/f9567193aea48ff7a4a0a6feed117e66ba00e78a))
* **walgit,api,cdk,agent-harness,hub,cli,docs:** main is the trunk: every push to main resets every stage branch, and agents push main ([#1948](https://github.com/accelerates-it/walde/issues/1948)) ([0f4f29e](https://github.com/accelerates-it/walde/commit/0f4f29eda80408b8122a4d6912dcb36f59b20bf6))


### Bug Fixes

* **api,cdk,sdk,cli,docs:** a cloud code deploy that runs out of time records why, has twice the time, and creates its stores four at a time ([#1972](https://github.com/accelerates-it/walde/issues/1972)) ([52f2f6c](https://github.com/accelerates-it/walde/commit/52f2f6c01dc9833392a0a8ff3a5e833309bdc774))
* **api,sdk,cli,docs:** a value saved while a cloud deploy runs reaches the task Lambdas before the deploy ends ([#1953](https://github.com/accelerates-it/walde/issues/1953)) ([#1954](https://github.com/accelerates-it/walde/issues/1954)) ([9cd5905](https://github.com/accelerates-it/walde/commit/9cd5905c51a6abf06cae510a87a89debfd9c83f0))
* **billing,api,cli,docs:** an overdue usage invoice ends when credits cover its debt ([#2012](https://github.com/accelerates-it/walde/issues/2012)) ([#2020](https://github.com/accelerates-it/walde/issues/2020)) ([81e0914](https://github.com/accelerates-it/walde/commit/81e09146e53647a31e7d419d1bd9bbe858914686))
* **sdk,cli,docs:** warn about required environment entries without a value after every deploy, and answer misconfigured tasks with the code misconfigured ([#1947](https://github.com/accelerates-it/walde/issues/1947)) ([b36a5c0](https://github.com/accelerates-it/walde/commit/b36a5c0573c9ff7ae2d0ac743e0c65d2df322909)), closes [#1942](https://github.com/accelerates-it/walde/issues/1942)

## [0.9.1](https://github.com/accelerates-it/walde/compare/v0.9.0...v0.9.1) (2026-12-21)


### Bug Fixes

* **release:** the release PR lifts every lagging linked package to the group version, and a guard fails any drift ([#1927](https://github.com/accelerates-it/walde/issues/1927)) ([9433b0a](https://github.com/accelerates-it/walde/commit/9433b0a3956acd97b47af8298661367a2889fe62))

## [0.9.0](https://github.com/accelerates-it/walde/compare/v0.8.0...v0.9.0) (2026-12-21)


### Features

* **billing:** integrate Stripe billing (specs 01-05) ([#1893](https://github.com/accelerates-it/walde/issues/1893)) ([f614513](https://github.com/accelerates-it/walde/commit/f614513ec45da7442b004d03347e460403ac1efe))
* **files:** native file storage: private stores, uploads and public files, developer tools ([#1855](https://github.com/accelerates-it/walde/issues/1855), [#1853](https://github.com/accelerates-it/walde/issues/1853), [#1854](https://github.com/accelerates-it/walde/issues/1854)) ([06c97fc](https://github.com/accelerates-it/walde/commit/06c97fced975331b98087634e883f77341f039fc))
* **files:** private file stores in handlers (issue [#1855](https://github.com/accelerates-it/walde/issues/1855), file storage part 1 of 3) ([715b112](https://github.com/accelerates-it/walde/commit/715b1120ea8e4606791cf00a3142a882b5b0a2c9))
* **files:** uploads, public file stores, and file developer tools (issues [#1853](https://github.com/accelerates-it/walde/issues/1853) and [#1854](https://github.com/accelerates-it/walde/issues/1854), file storage parts 2 and 3 of 3) ([19626b4](https://github.com/accelerates-it/walde/commit/19626b4a9aa8bb288e64487d37c368957d4cfd5f))
* scheduled and event-driven Task execution — schedule and event triggers, their alarms, telemetry and staff operations (issues [#1737](https://github.com/accelerates-it/walde/issues/1737) to [#1740](https://github.com/accelerates-it/walde/issues/1740)) ([2696c08](https://github.com/accelerates-it/walde/commit/2696c08b60de1e13c25969ff64248a61f4cad35f))


### Bug Fixes

* **cdk:** move the file admin routes into their own SiteFilesApi stack, and sync the lockfiles with the SDK's new dependency ([c44a8ed](https://github.com/accelerates-it/walde/commit/c44a8edd63310ce587f4bcd5842d9b74b4ec7b37))

## [0.8.0](https://github.com/accelerates-it/walde/compare/v0.7.0...v0.8.0) (2026-12-18)


### Miscellaneous Chores

* **cli:** released in lockstep with the walde group (no changes of its own)

## [0.7.0](https://github.com/accelerates-it/walde/compare/v0.6.0...v0.7.0) (2026-12-17)


### Features

* Walde Ledger — store extensions, chart of accounts, ledger (spec issues/2026-12-17-walde-ledger) ([#1833](https://github.com/accelerates-it/walde/issues/1833)) ([9f21b45](https://github.com/accelerates-it/walde/commit/9f21b45a45e8e350e632278a0cb0d3a3a0eaef00))

## [0.6.0](https://github.com/accelerates-it/walde/compare/v0.5.0...v0.6.0) (2026-12-17)


### Features

* **api,api-common,em-api,sdk,cli,cdk,em-hub,contracts,integ,docs:** customers and the em-hub look up the log line behind a cloud-code error id ([#1783](https://github.com/accelerates-it/walde/issues/1783)) ([#1797](https://github.com/accelerates-it/walde/issues/1797)) ([d2097d8](https://github.com/accelerates-it/walde/commit/d2097d8eeb588a4c58b9143b8630abd83c91c44d))
* **api,sdk,cli,hub,cdk,docs:** deploy history per environment with restore and deploy ([#1817](https://github.com/accelerates-it/walde/issues/1817)) ([0373b9b](https://github.com/accelerates-it/walde/commit/0373b9b2be52fcffc39ea1a853d5b75f39521ba4))
* **cli,em-cli,qa,integ,docs:** walde login sets a new password from stdin and names an expired temporary password ([#1781](https://github.com/accelerates-it/walde/issues/1781), [#1782](https://github.com/accelerates-it/walde/issues/1782)) ([#1794](https://github.com/accelerates-it/walde/issues/1794)) ([c56d582](https://github.com/accelerates-it/walde/commit/c56d582dd98ed1236d190dd4a82d66d43592a731))
* list a site's cloud code deploys, read one's outcome, and show what it changed ([#1784](https://github.com/accelerates-it/walde/issues/1784)) ([#1798](https://github.com/accelerates-it/walde/issues/1798)) ([61f8510](https://github.com/accelerates-it/walde/commit/61f85101b6304a744ea0ff8385fce62e40eb9dcf))
* **sdk,api,cli,vue,docs:** presets and Google sign-in for user pools ([#1818](https://github.com/accelerates-it/walde/issues/1818)) ([ba82625](https://github.com/accelerates-it/walde/commit/ba826258c25e81c580fa370d3122b9a295fb6ed2))


### Bug Fixes

* **cli,api,sdk,cdk,docs:** pushes wait for the cloud code deploy's outcome and fail when refused; concurrent deploys queue ([#1747](https://github.com/accelerates-it/walde/issues/1747), [#1751](https://github.com/accelerates-it/walde/issues/1751)) ([#1778](https://github.com/accelerates-it/walde/issues/1778)) ([0c017ff](https://github.com/accelerates-it/walde/commit/0c017ff70b66f5732c1db9f4e0ec59b346f9d9ae))
* **cli,sdk,api,skills,docs:** a workspace from walde init builds and pushes as the getting-started guide says ([#1750](https://github.com/accelerates-it/walde/issues/1750), [#1743](https://github.com/accelerates-it/walde/issues/1743), [#1756](https://github.com/accelerates-it/walde/issues/1756)) ([#1773](https://github.com/accelerates-it/walde/issues/1773)) ([e86e848](https://github.com/accelerates-it/walde/commit/e86e84816b08ad2bab580200f3db404783cdb7b6))
* **cli,sdk,skills,docs:** failing CLI commands exit non-zero with a clear message, and confirmations refuse to run without a terminal ([#1774](https://github.com/accelerates-it/walde/issues/1774)) ([059d3cc](https://github.com/accelerates-it/walde/commit/059d3cce2ca3ebc1e520512a2bf871e923165cff))

## [0.5.0](https://github.com/accelerates-it/walde/compare/v0.4.0...v0.5.0) (2026-12-15)


### Features

* **api,cdk,sdk,cli,agent-harness,skills:** Walde stores — the native document store: one table per store, access per handler, a schema version per document (spec issues/2026-12-05-walde-store) ([#1694](https://github.com/accelerates-it/walde/issues/1694)) ([efafbc5](https://github.com/accelerates-it/walde/commit/efafbc52ecc478fb58e29e7c05c7499e9b458aea))
* **api,sdk,cli,hub,cdk,em-api:** store browser across hub, CLI, and admin SDK ([#1699](https://github.com/accelerates-it/walde/issues/1699)) ([b584742](https://github.com/accelerates-it/walde/commit/b5847427d459e1d2ce5e24c5bdd87cf2eb445985))
* **sdk,api,cli,hub,agent-harness,skills,cdk,docs:** unified Task abstraction (spec issues/2026-12-13-unified-task-abstraction) ([#1712](https://github.com/accelerates-it/walde/issues/1712)) ([5ef7b65](https://github.com/accelerates-it/walde/commit/5ef7b65c88708fa36bb93db542cb5488de2f9f08)), closes [#1701](https://github.com/accelerates-it/walde/issues/1701)
* site environment variables and secrets ([#1700](https://github.com/accelerates-it/walde/issues/1700)) ([f0545cb](https://github.com/accelerates-it/walde/commit/f0545cb380b11e8b3f8536dea0e171122139ff38))
* Walde user pools (spec issues/2026-12-12-walde-user-pools, parts 1-6) ([#1721](https://github.com/accelerates-it/walde/issues/1721)) ([511ac15](https://github.com/accelerates-it/walde/commit/511ac15701babacfe2eaa2d8b1ac654d90b36a08))


### Bug Fixes

* **release:** the Release workflow accepts a release cut on a commit main contains, and can be dispatched by hand on the tag ([82ac15d](https://github.com/accelerates-it/walde/commit/82ac15dd5bb0c06384bbb197e6f8c99241ba58a7))

## [0.4.0](https://github.com/accelerates-it/walde/compare/v0.3.2...v0.4.0) (2026-12-02)


### Features

* agent hardening and platform-side content/assets ([#1349](https://github.com/accelerates-it/walde/issues/1349)) ([#1353](https://github.com/accelerates-it/walde/issues/1353)) ([2578758](https://github.com/accelerates-it/walde/commit/25787583c489c099e9ace2e3517ec974d5c8c4ef))
* **api, sdk, cli, hub:** reference and select field types, the reference index, the content manifest v2, and `walde content push-custom` — a validated relation between posts, a picker in the hub, and a manifest a frontend computes "children of" from (spec issues/2026-12-01-reference-fields, [#1615](https://github.com/accelerates-it/walde/issues/1615)) ([#1619](https://github.com/accelerates-it/walde/issues/1619)) ([c5399f1](https://github.com/accelerates-it/walde/commit/c5399f1471a2fc9f17154fd52f6c1094ef15a601))
* **api, sdk, hub, cli:** the site primary language (`defaultLocale`) — a declared language per site, a provisioning-free way to set it, and a content editor that stops failing silently (spec issues/2026-12-01-site-default-locale, [#1612](https://github.com/accelerates-it/walde/issues/1612)) ([#1614](https://github.com/accelerates-it/walde/issues/1614)) ([f713082](https://github.com/accelerates-it/walde/commit/f713082fa1d5cbfc14000cce8e4b9215904b51f7))
* **content:** soft delete and restore for posts, and three content-editor fixes ([5ea369f](https://github.com/accelerates-it/walde/commit/5ea369f6758fdbaffec06610a7c0883b2ee4f998))
* **content:** soft delete and restore for posts, plus three content-editor fixes ([5ebadfe](https://github.com/accelerates-it/walde/commit/5ebadfe72f65106f5022a017a234bad257928a8e))
* **gateway:** replace the NLB endpoint with platform service discovery ([#1249](https://github.com/accelerates-it/walde/issues/1249)) ([369c72c](https://github.com/accelerates-it/walde/commit/369c72c834daf3d7c2f9bebe5c0be418b2aac472))
* **hub:** manage site custom domains from the Home stage cards ([#1239](https://github.com/accelerates-it/walde/issues/1239)) ([#1241](https://github.com/accelerates-it/walde/issues/1241)) ([6ee8b8e](https://github.com/accelerates-it/walde/commit/6ee8b8e298f167150cc4b2806e718923fd00dacd))


### Bug Fixes

* **cli:** install cloud package dependencies before the UI build in walde push ([#1108](https://github.com/accelerates-it/walde/issues/1108)) ([026c186](https://github.com/accelerates-it/walde/commit/026c1862f61abe916ef3ac555ca11e6c49d48190))
