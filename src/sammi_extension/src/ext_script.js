//scope here is global, make sure to prefix any defined things with "fixerupper"
fixerUpper = null
;(async () => {
	class FixerUpper {
		INI_DATA_PATH = "landies_extensions/fixer_upper/data.ini"
		DEV = true
		settings = null
		#helperSocket = null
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
		#generateDefaultSettings() {
			return {
				server: {
					port: 56384,
				},
			}
		}
		constructor() {
			this.settings = this.#generateDefaultSettings()
			this.#helperSocket = new HelperSocket()
		}
	}
	
	class HelperSocket {
		#socket = null
		#PORT = 58764
		constructor() {
			this.#connect()
		}
		#connect() {
			if (this.#socket !== null) return
			const socket = new WebSocket(`ws://127.0.0.1:${this.#PORT}`)
	
			socket.onopen = (e) => {
				fixerUpper.utils.log("Connected to helper.", true)
			}
	
			socket.onmessage = (e) => {
				fixerUpper.utils.log("new message")
				console.log(e)
			}
	
			socket.onclose = (e) => {
				fixerUpper.utils.log("Disconnected from helper.", true)
				console.error(e)
			}
	
			socket.onerror = (e) => {
				fixerUpper.utils.log("Had error with helper connection.", true)
				console.error(e)
			}
	
			this.#socket = socket
		}
	}
	if (!fixerUpper) {
		fixerUpper = new FixerUpper()
	}
})()
