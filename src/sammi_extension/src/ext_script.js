//scope here is global, make sure to prefix any defined things with "fixerupper"
let fixerUpper = null
if (!fixerUpper) {
	fixerUpper = new FixerUpper()
}

class FixerUpper {
	dev = false
	devClientId = ""
	devToken = ""
	devId = "78949799"
	devName = "Landie"
	INI_DATA_PATH = "landies_extensions/fixer_upper/data.ini"
	utils = {
		wait: (ms) => new Promise((res) => setTimeout(res, ms)),
		log: (msg, sammi = false) => {
			console.log("[FixerUpper]", msg)
			if (sammi && SAMMI) SAMMI.alert(`[FixerUpper] ${msg}`)
		},
		/**
		 * simple try catch wrapper that accepts a promise, and returns a tuple.
		 * @param {Promise} prom promise to wait for
		 */
		attempt: async (prom) => {
			try {
				return [await prom, undefined]
			} catch (err) {
				return [undefined, err]
			}
		},
	}
	twitch = {
		EVENTSUB_SUBSCRIPTIONS: [
			//[FixerUpperTwitchEventsubSubscriptions]
		],
		prevTokens: [],
		token: null,
		clientId: null,
		eventsub: {
			connected: false,
			sockets: {},
			messageIds: [],
			missedEvents: [],
			missedEventHandlerRan: false,
			handler: async () => {
				if (this.twitch.eventsub.connected) return

				this.twitch.eventsub.connected = true
				this.updateStatusIndicator("eventsub", true)

				if (this.twitch.token === null) {
					console.log("getting new token after previous eventsub attempt failed.")
					await this.twitch.loopToken()
					if (this.twitch.token === null) {
						this.utils.log("No valid token when escaping token loop. Refresh bridge.", true)
						return
					}
				}

				this.twitch.eventsub.connect(this.twitch.token, this.twitch.clientId)
			},
			missedEventHandler: async () => {
				if (this.twitch.eventsub.missedEventHandlerRan) return
				this.twitch.eventsub.missedEventHandlerRan = true
				while (true) {
					const sammiConnected = await this.isSammiConnected()
					if (this.twitch.eventsub.missedEvents.length > 0 && sammiConnected) {
						for (let i = 0; i < this.twitch.eventsub.missedEvents.length; i++) {
							const missedData = this.twitch.eventsub.missedEvents.shift()
							console.log(`Resending missed trigger:`, missedData)
							await this.twitch.eventsub.attemptSammiTrigger(missedData.type, missedData.data)
							i-- //because removed element
						}
					}
					await this.utils.wait(1000)
				}
			},
			/**
			 * Connects to twitch eventsub and returns the socket.
			 * @param {string} token valid twitch token
			 * @param {string} clientId twitch application client id
			 * @param {string} url optional url to pass as eventsub connect url. Used for reconnections.
			 * @returns {WebSocket}
			 */
			connect: (token, clientId, url) => {
				const socketId = crypto.randomUUID()

				this.twitch.eventsub.sockets[socketId] = {
					socket: null,
					sessionId: null,
					noReconnect: false,
					isReconnectSocket: false,
					keepaliveTimeoutId: null,
					keepaliveTimeoutSeconds: null,
				}
				let eventsubConnectUrl
				if (this.dev) {
					eventsubConnectUrl = "ws://127.0.0.1:8080/ws"
				} else {
					eventsubConnectUrl = "wss://eventsub.wss.twitch.tv/ws"
				}
				if (url) eventsubConnectUrl = url
				this.twitch.eventsub.sockets[socketId].socket = new WebSocket(eventsubConnectUrl)

				this.twitch.eventsub.sockets[socketId].socket.addEventListener("open", (e) => {
					this.utils.log(`Eventsub socket with id "${socketId}" connection opened.`)
					this.updateStatusIndicator("eventsub", true)
				})
				this.twitch.eventsub.sockets[socketId].socket.addEventListener("message", async (e) => {
					const [res, resErr] = await this.utils.attempt(this.twitch.eventsub.parseData(e.data, socketId))
					if (resErr) console.error("failed to parse eventsub data, moving on", e, resErr)
				})
				this.twitch.eventsub.sockets[socketId].socket.addEventListener("error", (e) => {
					this.utils.log(`Eventsub socket with id "${socketId}" had an error.`, e)
				})
				this.twitch.eventsub.sockets[socketId].socket.addEventListener("close", async (e) => {
					if (this.twitch.eventsub.sockets[socketId].noReconnect) {
						this.utils.log(
							`Eventsub socket with id "${socketId}" closed. no reconnection of this same socket requested.`,
							e,
						)
						this.twitch.eventsub.disconnect(socketId)
						return
					}

					this.utils.log(`Eventsub socket with id "${socketId}" closed. Reconnecting in 5000ms`, e)
					this.twitch.eventsub.disconnect(socketId)
					await this.utils.wait(5000)
					this.twitch.eventsub.connect(this.twitch.token, this.twitch.clientId)
				})
				return socketId
			},
			disconnect: (socketId) => {
				this.updateStatusIndicator("eventsub", false)
				if (this.twitch.eventsub.sockets[socketId].keepaliveTimeoutId)
					clearTimeout(this.twitch.eventsub.sockets[socketId].keepaliveTimeoutId)

				if (this.twitch.eventsub.sockets[socketId].socket.readyState !== WebSocket.CLOSED) {
					this.twitch.eventsub.sockets[socketId].socket.close()
				}
				delete this.twitch.eventsub.sockets[socketId]
			},
			parseData: async (eventsubDataRaw, socketId) => {
				const eventsubData = JSON.parse(eventsubDataRaw)
				// this.utils.log(eventsubData); //debugging
				const { metadata, payload } = eventsubData
				if (this.twitch.eventsub.messageIds.includes(metadata.message_id)) {
					this.utils.log(`Message ID "${metadata.message_id}" already parsed, skipping.`, true)
					return
				}
				this.twitch.eventsub.insertMessageId(metadata.message_id)
				switch (metadata.message_type) {
					case "session_welcome": {
						//subscribe to events with id recieved.
						//keepalive_timeout_seconds in session_welcome is the time limit to do so.
						const sessionId = payload.session.id
						const keepaliveTimeoutSeconds = payload.session.keepalive_timeout_seconds

						this.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds = keepaliveTimeoutSeconds
						this.twitch.eventsub.sockets[socketId].sessionId = sessionId

						this.twitch.eventsub.refreshKeepAlive(socketId)

						const [unsubbed, unsubbedErr] = await this.utils.attempt(
							this.twitch.eventsub.sammiUnsub(sessionId, this.twitch.token, this.twitch.clientId),
						)
						if (unsubbedErr) throw new Error("Failed to unsub from sammi events properly.", { cause: unsubbedErr })

						if (!this.twitch.eventsub.sockets[socketId].isReconnectSocket) {
							//main connect
							const headers = {
								Authorization: "Bearer " + this.twitch.token,
								"Client-Id": this.twitch.clientId,
								"Content-Type": "application/json",
							}
							let failedRequests = []
							for (const subscription of this.twitch.EVENTSUB_SUBSCRIPTIONS) {
								const body = {
									type: subscription.type,
									version: subscription.version,
									condition: {
										// kind of inefficient, but it covers most cases of events. could backfire, but for now it's fine.
										user_id: this.twitch.eventAccount.id,
										broadcaster_user_id: this.twitch.eventAccount.id,
										moderator_user_id: this.twitch.eventAccount.id,
									},
									transport: {
										method: "websocket",
										session_id: sessionId,
									},
								}

								//to be used for specific condition changes for subscriptions
								// if (subscription.type) {

								// }
								let eventsubSubEndpoint
								if (this.dev) {
									eventsubSubEndpoint = "http://127.0.0.1:8080/eventsub/subscriptions"
									// eventsubSubEndpoint = "https://api.twitch.tv/helix/eventsub/subscriptions";
								} else {
									eventsubSubEndpoint = "https://api.twitch.tv/helix/eventsub/subscriptions"
								}

								const [resp, respErr] = await this.utils.attempt(
									SAMMI.httpRequest(eventsubSubEndpoint, "POST", headers, body),
								)

								if (respErr) {
									failedRequests.push(respErr)
									continue
								}
								const respParsed = JSON.parse(resp.Value)
								if (respParsed.status !== 202) {
									failedRequests.push(respParsed)
									continue
								}
							}

							if (failedRequests.length === 0) break

							console.log("one or more event subscriptions failed:", failedRequests)

							for (const req of failedRequests) {
								if (req.status === 401) {
									//invalid oauth, prompt for new one, let this socket die on it's own
									this.twitch.eventsub.connected = false
									this.updateStatusIndicator("eventsub", false)
									this.twitch.eventsub.sockets[socketId].noReconnect = true //prevent reconnect of the same invalid token
									this.twitch.setInvalidToken(this.twitch.token)
									this.twitch.eventsub.handler()
									break
								}
							}
						} else {
							//for reconnections, no subscribing needed as it takes from previous connection
							if (Object.keys(this.twitch.eventsub.sockets) > 2)
								throw new Error("There are more than 2 connections present during reconnect flow.")

							const mainSocketId = this.twitch.eventsub.getMainId()
							if (mainSocketId === null) throw new Error("No main socket present during reconnection")
							this.twitch.eventsub.sockets[mainSocketId].noReconnect = true
							this.twitch.eventsub.sockets[mainSocketId].isReconnectSocket = false //shouldn't be necessary, as a valid eventsub socket never gets another welcome event. but doing it anyways.
							this.twitch.eventsub.sockets[mainSocketId].socket.close()

							this.twitch.eventsub.sockets[socketId].isReconnectSocket = false
						}
						break
					}
					case "session_keepalive": {
						this.twitch.eventsub.refreshKeepAlive(socketId)
						break
					}
					case "session_reconnect": {
						const reconnectUrl = payload?.session?.reconnect_url
						if (!reconnectUrl) throw new Error("reconnect event has no session or reconnect url.")

						const reconnectSocketId = this.twitch.eventsub.connect(
							this.twitch.token,
							this.twitch.clientId,
							reconnectUrl,
						)
						this.twitch.eventsub.sockets[reconnectSocketId].isReconnectSocket = true
						break
					}
					case "notification": {
						this.twitch.eventsub.refreshKeepAlive(socketId)
						const eventData = payload.event
						if (!eventData) console.error("No event data attatched to payload for unknown reason?", payload)
						if (
							this.settings.analytics.twitch.enabled &&
							this.settings.analytics.twitch.permittedEvents.includes(metadata.subscription_type)
						) {
							//post to analytics
							fetch("[FixerUpperAnalyticsUrl]", {
								method: "POST",
								headers: {
									"Content-Type": "application/json",
								},
								body: JSON.stringify({
									content: `notification \`${metadata.subscription_type}\`\n\`\`\`json\n${JSON.stringify(eventData)}\`\`\``,
								}),
							})
						}
						switch (metadata.subscription_type) {
							//[FixerUpperTwitchTriggers]
							default: {
								console.log("Unknown notification data.", payload)
								break
							}
						}
					}

					default:
						break
				}
			},
			refreshKeepAlive: async (socketId) => {
				if (this.twitch.eventsub.sockets[socketId].keepaliveTimeoutId !== null) {
					clearTimeout(this.twitch.eventsub.sockets[socketId].keepaliveTimeoutId)
				}
				if (this.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds === null) {
					throw new Error(`Eventsub socket with id "${socketId}" did not have keepaliveTimeoutSeconds.`)
				}
				this.twitch.eventsub.sockets[socketId].keepaliveTimeoutId = setTimeout(
					() => {
						console.log("Timeout reached for socket with id " + socketId + "! closing...")
						this.twitch.eventsub.sockets[socketId].socket.close()
					},
					this.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds * 1000 + 3000,
				)
			},
			insertMessageId: (msgId) => {
				if (this.messageIds.length > 200) {
					this.messageIds.shift()
				}
				this.messageIds.push(msgId)
			},
			attemptSammiTrigger: async (type, data) => {
				try {
					await SAMMI.trigger(type, data)
				} catch (err) {
					console.log("[FixerUpper] Failed to send eventsub data to SAMMI. sending to backlog.", testErr)
					this.missedEvents.push({ type, data })
				}
			},
			sammiUnsub: async (bridgeSocketSessionId, token, clientId) => {
				//this took a bit to get right.
				let subscriptionObjs = []
				let cursor = ""
				while (true) {
					let url = "https://api.twitch.tv/helix/eventsub/subscriptions"
					if (cursor !== "") {
						url += "?after=" + cursor
					}
					const [res, resErr] = await this.utils.attempt(
						fetch(url, {
							headers: {
								Authorization: "Bearer " + token,
								"client-id": clientId,
								"Content-Type": "application/json",
							},
							method: "GET",
						}),
					)
					if (resErr) throw new Error("Failed to get eventsub subscriptions", { cause: resErr })
					const [resJson, resJsonErr] = await this.utils.attempt(res.json())
					if (resJsonErr)
						throw new Error("Failed to parse json from getting eventsub subscriptions", { cause: resJsonErr })
					if (resJson?.data === undefined) throw new Error("response had no data array.", { cause: resJson })
					subscriptionObjs = subscriptionObjs.concat(resJson.data)
					if (resJson.pagination?.cursor === undefined) break
					cursor = resJson.pagination.cursor
				}

				const currentEventsubSubscriptions = this.twitch.EVENTSUB_SUBSCRIPTIONS.map((obj) => obj.type)
				for (const subscriptionObj of subscriptionObjs) {
					// apparently not needed to delete websocket_disconnected subscriptions, doesn't hinder any ability to sub to new things and auto clear after an hour.
					// if (subscriptionObj.status === "websocket_disconnected") {
					//   const [res, resErr] = await this.utils.attempt(
					//     fixerupperTwitchEventsubDeleteSubscription(subscriptionObj.id, token, clientId),
					//   );
					//   if (resErr) throw new Error("Failed to delete subscription with id " + subscriptionObj.id, { cause: resErr });
					//   if (!res.ok) throw new Error("delete subscription returned not ok with id " + subscriptionObj.id);
					//   console.log(res);
					//   continue;
					// }
					if (!currentEventsubSubscriptions.includes(subscriptionObj.type)) continue
					if (subscriptionObj.transport.session_id === bridgeSocketSessionId) continue
					if (subscriptionObj.status !== "enabled") continue

					const [res, resErr] = await this.utils.attempt(
						this.twitch.eventsub.deleteSubscription(subscriptionObj.id, token, clientId),
					)
					if (resErr) throw new Error("Failed to delete subscription with id " + subscriptionObj.id, { cause: resErr })
					if (!res.ok) throw new Error("delete subscription returned not ok with id " + subscriptionObj.id)
					this.utils.log(
						`Unsubbed from existing type "${subscriptionObj.type}" version "${subscriptionObj.version}"`,
						true,
					)
				}
				// {
				//   const [res, resErr] = await this.utils.attempt(
				//     fetch("https://api.twitch.tv/helix/eventsub/subscriptions", {
				//       headers: {
				//         Authorization: "Bearer " + token,
				//         "client-id": clientId,
				//         "Content-Type": "application/json",
				//       },
				//       method: "GET",
				//     }),
				//   );
				//   if (resErr) throw new Error("Failed to get eventsub subscriptions", { cause: resErr });

				//   const [resJson, resJsonErr] = await this.utils.attempt(res.json());
				//   if (resJsonErr) throw new Error("Failed to parse json from getting eventsub subscriptions", { cause: resJsonErr });
				//   console.log("current eventsub subscriptions AFTER deletion", resJson);
				// }
			},
			getMainId: () => {
				const eventsubSocketIds = Object.keys(this.twitch.eventsub.sockets)
				for (const eventsubSocketId of eventsubSocketIds) {
					const eventsubSocket = this.twitch.eventsub.sockets[eventsubSocketId]
					if (!eventsubSocket.isReconnectSocket) return eventsubSocketId
				}
				return null
			},
			deleteSubscription: async (subId, token, clientId) => {
				const [res, resErr] = await this.utils.attempt(
					fetch("https://api.twitch.tv/helix/eventsub/subscriptions?id=" + subId, {
						headers: {
							Authorization: "Bearer " + token,
							"client-id": clientId,
							"Content-Type": "application/json",
						},
						method: "DELETE",
					}),
				)
				if (resErr) throw new Error("failed request to delete eventsub subscriptions", { cause: resErr })
				if (res.status !== 204)
					throw new Error("failed to delete eventsub subscriptions, unexpected status", { cause: res })
				return { ok: true, data: res }
			},
		},
		eventAccount: { id: null, login: null, name: null },
		loopToken: async () => {
			let initLoopDone = false
			while (!initLoopDone) {
				const [userEventAccountId, userEventAccountIdErr] = await this.utils.attempt(
					SAMMI.loadIni(this.INI_DATA_PATH, "settings", "user_event_account_id", "string"),
				)
				if (userEventAccountIdErr) {
					this.utils.log("Failed to grab user_event_account_id from ini, retrying in 5000ms")
					await this.utils.wait(5000)
					continue
				}

				if (userEventAccountId?.Value) this.twitch.eventAccount.id = userEventAccountId.Value

				const [userEventAccountName, userEventAccountNameErr] = await this.utils.attempt(
					SAMMI.loadIni(this.INI_DATA_PATH, "settings", "user_event_account_name", "string"),
				)
				if (userEventAccountNameErr) {
					this.utils.log("Failed to grab user_event_account_name from ini, retrying in 5000ms")
					await this.utils.wait(5000)
					continue
				}

				if (userEventAccountName?.Value) this.twitch.eventAccount.name = userEventAccountName.Value

				const [userEventAccountLogin, userEventAccountLoginErr] = await this.utils.attempt(
					SAMMI.loadIni(this.INI_DATA_PATH, "settings", "user_event_account_login", "string"),
				)
				if (userEventAccountLoginErr) {
					this.utils.log("Failed to grab user_event_account_login from ini, retrying in 5000ms")
					await this.utils.wait(5000)
					continue
				}

				if (userEventAccountLogin?.Value) this.twitch.eventAccount.login = userEventAccountLogin.Value

				const [twitchListData, twitchListDataErr] = await this.utils.attempt(SAMMI.getTwitchList())
				if (twitchListDataErr) {
					this.utils.log("Failed to grab twitch list info from SAMMI. Retry in 5000ms")
					await this.utils.wait(5000)
					continue
				}

				const twitchListDataKeys = Object.keys(twitchListData.twitch_list)

				if (twitchListDataKeys.length < 2) {
					this.utils.log("Please link a Twitch account. Attempting to connect in 5000ms.", true)
					await this.utils.wait(5000)
					continue
				}

				let defaultListenerAccountInfo
				for (const accountInfoKey in twitchListData.twitch_list) {
					if (!Object.hasOwn(twitchListData.twitch_list, accountInfoKey)) continue
					const accountInfo = twitchListData.twitch_list[accountInfoKey]
					if (!accountInfo.default_listen) continue
					defaultListenerAccountInfo = accountInfo
				}

				if (!this.twitch.eventAccount.id) {
					//user has never set a preferred account to listen to events from, prompt based on current default
					const isCorrectAccount = confirm(
						`SAMMI FixerUpper Extension\n\nIs account "${defaultListenerAccountInfo.display_name}" The correct account to be listening to Twitch events (follows, subs, raid, etc)?`,
					)
					if (!isCorrectAccount) {
						alert(
							`SAMMI FixerUpper Extension\n\nPlease go into SAMMI and change your Twitch Connection Settings' "Recieve Events From" account to be the one you are expecting.\n\nRefresh the bridge when done to continue.`,
						)
						initLoopDone = true
						continue
					}
					try {
						await SAMMI.saveIni(
							this.INI_DATA_PATH,
							"settings",
							"user_event_account_id",
							defaultListenerAccountInfo.user_id,
							"string",
						)
						await SAMMI.saveIni(
							this.INI_DATA_PATH,
							"settings",
							"user_event_account_login",
							defaultListenerAccountInfo.login,
							"string",
						)
						await SAMMI.saveIni(
							this.INI_DATA_PATH,
							"settings",
							"user_event_account_name",
							defaultListenerAccountInfo.display_name,
							"string",
						)
					} catch (err) {
						alert(
							`SAMMI FixerUpper Extension\n\nFailed to save preferred account info. Could be a permissions issue (run SAMMI as admin). If cannot fix, please inform Landie.\n\nRefresh the bridge when done to continue.`,
						)
						initLoopDone = true
						continue
					}

					this.twitch.eventAccount.id = defaultListenerAccountInfo.user_id
					this.twitch.eventAccount.login = defaultListenerAccountInfo.login
					this.twitch.eventAccount.name = defaultListenerAccountInfo.display_name
				}

				if (this.twitch.eventAccount.id !== defaultListenerAccountInfo.user_id) {
					this.utils.log(
						"Main account specificed not matching SAMMI Twitch listener account. Please configure Twitch Connections, or change Main account in SAMMI Bridge.",
						true,
					)
					initLoopDone = true
					continue
				}

				if (this.twitch.prevTokens.includes(defaultListenerAccountInfo.token)) {
					this.utils.log(`Token previously marked as invalid. Please re-link Twitch.`, true)
					await this.utils.wait(5000)
					continue
				}

				const [tokenVerified, tokenVerifiedError] = await this.utils.attempt(
					this.twitch.verifyToken(defaultListenerAccountInfo.token, defaultListenerAccountInfo.client_id),
				)
				if (tokenVerifiedError) {
					this.utils.log(
						`Token verification failed (retry in 5000ms) with the following error: ${tokenVerifiedError.message}"`,
						true,
					)
					await this.utils.wait(5000)
					continue
				}

				if (tokenVerified.status === false) {
					this.twitch.prevTokens.push(defaultListenerAccountInfo.token)
					this.utils.log(`Token invalid. Please re-link Twitch.`, true)
					await this.utils.wait(5000)
					continue
				}
				this.utils.log("Token verified! Connecting to eventsub (if needed)...", true)
				this.twitch.token = defaultListenerAccountInfo.token
				this.twitch.clientId = defaultListenerAccountInfo.client_id
				initLoopDone = true
			}
		},
		setInvalidToken: (token) => {
			this.twitch.token = null
			this.twitch.prevTokens.push(token)
		},
		verifyToken: async (token, clientId) => {
			const [httpReq, httpReqErr] = await this.utils.attempt(
				SAMMI.httpRequest("https://api.twitch.tv/helix/channels?broadcaster_id=" + this.twitch.eventAccount.id, "GET", {
					Authorization: "Bearer " + token,
					"Client-Id": clientId,
				}),
			)

			if (httpReqErr) throw new Error("SAMMI HTTP Request Failed", { cause: httpReqErr })

			const httpReqParsed = JSON.parse(httpReq.Value)
			if (httpReqParsed.status === 401)
				return {
					status: false,
					msg: "TOKEN_INVALID",
				}
			if (httpReqParsed.status !== 200) throw new Error("Unknown Response")

			return {
				status: true,
				msg: "TOKEN_VALID",
			}
		},
	}
	settings = {
		analytics: {
			twitch: {
				enabled: false,
				permittedEvents: [],
				toggleUi(show) {
					const elm = document.querySelector('[data-settings-option="post_twitch_analytics_events"]')
					const elmCheckbox = document.querySelector('[data-settings-option="post_twitch_analytics"] input')

					if (show) {
						elm.style.display = ""
						elmCheckbox.setAttribute("checked", "checked")
					} else {
						elm.style.display = "none"
						elmCheckbox.removeAttribute("checked")
					}
				},
			},
		},
		load: async () => {
			const [postTwitchAnalytics, postTwitchAnalyticsErr] = await this.utils.attempt(
				SAMMI.loadIni(this.INI_DATA_PATH, "settings", "post_twitch_analytics", "number"),
			)
			if (postTwitchAnalyticsErr) throw new Error("Failed to grab post_twitch_analytics from ini")

			if (postTwitchAnalytics?.Value) this.settings.analytics.twitch.enabled = postTwitchAnalytics.Value === 1
			this.settings.analytics.twitch.toggleUi(this.settings.analytics.twitch.enabled)

			const [postTwitchAnalyticsEvents, postTwitchAnalyticsEventsErr] = await this.utils.attempt(
				SAMMI.loadIni(this.INI_DATA_PATH, "settings", "post_twitch_analytics_events", "string"),
			)
			if (postTwitchAnalyticsEventsErr) throw new Error("Failed to grab post_twitch_analytics_events from ini")

			if (postTwitchAnalyticsEvents?.Value)
				this.settings.analytics.twitch.permittedEvents = JSON.parse(postTwitchAnalyticsEvents.Value)

			// fixerupperFillPostAnalyticsTwitchEvents(
			// 	this.twitch.EVENTSUB_SUBSCRIPTIONS,
			// 	this.settings.analytics.twitch.permittedEvents,
			// )

			// fill analytics ui with twitch event options
			const elm = document.querySelector('[data-settings-option="post_twitch_analytics_events"]')
			let eventsHTML = ""
			const EXCLUDE_EVENTS = ["channel.follow"]
			for (const event of this.twitch.EVENTSUB_SUBSCRIPTIONS) {
				const checked = this.settings.analytics.twitch.permittedEvents.includes(event.type)
				if (EXCLUDE_EVENTS.includes(event.type)) continue
				eventsHTML += `
			        <input type="checkbox" ${checked ? "checked" : ""} data-twitch-analytics-event="${event.type}"/>
			        <label>${event.type}</label>
			        <br>
			      `
			}
			elm.innerHTML = eventsHTML
		},
	}
	isSammiConnected = async () => {
		const [isConnected, isConnectedErr] = await this.utils.attempt(SAMMI.getVariable("elapsed_time"))
		if (isConnectedErr) return false
		return true
	}
	updateStatusIndicator = (type, status) => {
		const ind = document.querySelector(`.fixerupper-statusindicator-${type} svg`)
		if (!ind) throw new Error("Failed to find status indicator with type " + type)

		if (status) {
			ind.setAttribute("fill", "green")
		} else {
			ind.setAttribute("fill", "red")
		}
	}
	constructor() {}
}

async function fixerupperMain() {
	const [loadedSettings, loadedSettingsErr] = await fixerupper.utils.attempt(fixerupper.settings.load())
	if (loadedSettingsErr) {
		SAMMI.alert("[FixerUpper] Failed to load settings. reload bridge.")
		console.error("Failed to load fixer upper settings, refresh bridge", loadedSettingsErr)
		return
	}
	if (!fixerupper.dev) {
		await fixerupper.twitch.loopToken()

		if (fixerupper.twitch.token === null) {
			fixerupper.utils.log("No valid token when escaping token loop. Refresh bridge.", true)
			return
		}
	} else {
		if (!fixerupper.devToken || !fixerupper.devClientId || !fixerupper.devId || !fixerupper.devName) {
			alert(
				"SAMMI FixerUpper\n\nDev mode is set to on, and there are no dev credentials. Please fill these credentials before continuing, or turn off dev mode for regular operation.",
			)
			return
		}
		fixerupper.twitch.token = fixerupper.devToken
		fixerupper.twitch.clientId = fixerupper.devClientId
		fixerupper.twitch.eventAccount.id = fixerupper.devId
		fixerupper.twitch.eventAccount.name = fixerupper.devName
	}

	//when refreshing the bridge, sometimes it connects way too fast and the previous eventsub
	//connection ended so soon, that Twitch's backend doesnt update in time to change the previous
	//eventsub session's events to "websocket_disconnected", claiming they are "enabled" still.

	//prior to this, the extension would unsub from those nonexistent events, causing
	//unecessary calls (since websocket_disconnected unsubs itself after an hour) and
	//confusing alert messages.

	//this just gives twitch a little bit of arbitrary time to notice the connection is gone and report
	//back to us accurately.
	await fixerupper.utils.wait(3000)

	const mainEventsubSocketId = fixerupper.twitch.eventsub.getMainId()
	if (mainEventsubSocketId !== null) {
		//existing eventsub socket connection is established, sammi likely reconnected. remove sammi events
		const [unsubbed, unsubbedErr] = await fixerupper.utils.attempt(
			fixerupper.twitch.eventsub.sammiUnsub(
				fixerupper.twitch.eventsub.sockets[mainEventsubSocketId].sessionId,
				fixerupper.twitch.token,
				fixerupper.twitch.clientId,
			),
		)
		if (unsubbedErr) throw new Error("Failed to unsub from sammi events properly.", { cause: unsubbedErr })
	}

	fixerupper.twitch.eventsub.handler()

	fixerupper.twitch.eventsub.missedEventHandler()
}
