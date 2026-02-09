//scope here is global, make sure to prefix any defined things with "fixerupper"
if (!window.fixerupperData) {
  window.fixerupperData = {
    dev: false,
    devClientId: "",
    devToken: "",
    devId: "78949799",
    devName: "Landie",
    INI_DATA_PATH: "landies_extensions/fixer_upper/data.ini",
    utils: {
      wait: (ms) => new Promise((res) => setTimeout(res, ms)),
      log: (msg, sammi = false) => {
        console.log("[FixerUpper]", msg);
        if (sammi && SAMMI) SAMMI.alert(`[FixerUpper] ${msg}`);
      },
    },
    twitch: {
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
        insertMessageId(msgId) {
          if (this.messageIds.length > 200) {
            this.messageIds.shift();
          }
          this.messageIds.push(msgId);
        },
        async attemptSammiTrigger(type, data) {
          try {
            await SAMMI.trigger(type, data);
          } catch (err) {
            console.log("[FixerUpper] Failed to send eventsub data to SAMMI. sending to backlog.", testErr);
            this.missedEvents.push({ type, data });
          }
        },
      },
      eventAccount: { id: null, login: null, name: null },
    },
    settings: {
      analytics: {
        twitch: {
          enabled: false,
          permittedEvents: [],
        },
      },
    },
  };
}

async function fixerupperMain() {
  const [loadedSettings, loadedSettingsErr] = await fixerupperAttempt(fixerupperLoadSettings());
  if (loadedSettingsErr) {
    SAMMI.alert("[FixerUpper] Failed to load settings. reload bridge.");
    console.error("Failed to load fixer upper settings, refresh bridge", loadedSettingsErr);
    return;
  }
  if (!fixerupperData.dev) {
    await fixerupperTwitchLoopToken();

    if (fixerupperData.twitch.token === null) {
      fixerupperData.utils.log("No valid token when escaping token loop. Refresh bridge.", true);
      return;
    }
  } else {
    if (!fixerupperData.devToken || !fixerupperData.devClientId || !fixerupperData.devId || !fixerupperData.devName) {
      alert(
        "SAMMI FixerUpper\n\nDev mode is set to on, and there are no dev credentials. Please fill these credentials before continuing, or turn off dev mode for regular operation.",
      );
      return;
    }
    fixerupperData.twitch.token = fixerupperData.devToken;
    fixerupperData.twitch.clientId = fixerupperData.devClientId;
    fixerupperData.twitch.eventAccount.id = fixerupperData.devId;
    fixerupperData.twitch.eventAccount.name = fixerupperData.devName;
  }

  //when refreshing the bridge, sometimes it connects way too fast and the previous eventsub
  //connection ended so soon, that Twitch's backend doesnt update in time to change the previous
  //eventsub session's events to "websocket_disconnected", claiming they are "enabled" still.

  //prior to this, the extension would unsub from those nonexistent events, causing
  //unecessary calls (since websocket_disconnected unsubs itself after an hour) and
  //confusing alert messages.
  
  //this just gives twitch a little bit of arbitrary time to notice the connection is gone and report
  //back to us accurately.
  await fixerupperData.utils.wait(3000)

  const mainEventsubSocketId = fixerupperTwitchGetMainEventsubId();
  if (mainEventsubSocketId !== null) {
    //existing eventsub socket connection is established, sammi likely reconnected. remove sammi events
    const [unsubbed, unsubbedErr] = await fixerupperAttempt(
      fixerupperTwitchEventsubSammiUnsub(
        fixerupperData.twitch.eventsub.sockets[mainEventsubSocketId].sessionId,
        fixerupperData.twitch.token,
        fixerupperData.twitch.clientId,
      ),
    );
    if (unsubbedErr) throw new Error("Failed to unsub from sammi events properly.", { cause: unsubbedErr });
  }

  fixerupperTwitchEventsubHandler();

  fixerupperTwitchEventsubMissedEventHandler();
}

async function fixerupperLoadSettings() {
  const [postTwitchAnalytics, postTwitchAnalyticsErr] = await fixerupperAttempt(
    SAMMI.loadIni(fixerupperData.INI_DATA_PATH, "settings", "post_twitch_analytics", "number"),
  );
  if (postTwitchAnalyticsErr) throw new Error("Failed to grab post_twitch_analytics from ini");

  if (postTwitchAnalytics?.Value) fixerupperData.settings.analytics.twitch.enabled = postTwitchAnalytics.Value === 1;
  fixerupperTogglePostAnalyticsTwitchEvents(fixerupperData.settings.analytics.twitch.enabled);

  const [postTwitchAnalyticsEvents, postTwitchAnalyticsEventsErr] = await fixerupperAttempt(
    SAMMI.loadIni(fixerupperData.INI_DATA_PATH, "settings", "post_twitch_analytics_events", "string"),
  );
  if (postTwitchAnalyticsEventsErr) throw new Error("Failed to grab post_twitch_analytics_events from ini");

  if (postTwitchAnalyticsEvents?.Value)
    fixerupperData.settings.analytics.twitch.permittedEvents = JSON.parse(postTwitchAnalyticsEvents.Value);

  fixerupperFillPostAnalyticsTwitchEvents(
    fixerupperData.twitch.EVENTSUB_SUBSCRIPTIONS,
    fixerupperData.settings.analytics.twitch.permittedEvents,
  );
}
function fixerupperFillPostAnalyticsTwitchEvents(events, permittedEvents) {
  const elm = document.querySelector('[data-settings-option="post_twitch_analytics_events"]');
  let eventsHTML = "";
  const EXCLUDE_EVENTS = ["channel.follow"];
  for (const event of events) {
    const checked = permittedEvents.includes(event.type);
    if (EXCLUDE_EVENTS.includes(event.type)) continue;
    eventsHTML += `
        <input type="checkbox" ${checked ? "checked" : ""} data-twitch-analytics-event="${event.type}"/>
        <label>${event.type}</label>
        <br>
      `;
  }
  elm.innerHTML = eventsHTML;
}
function fixerupperTogglePostAnalyticsTwitchEvents(show) {
  const elm = document.querySelector('[data-settings-option="post_twitch_analytics_events"]');
  const elmCheckbox = document.querySelector('[data-settings-option="post_twitch_analytics"] input');

  if (show) {
    elm.style.display = "";
    elmCheckbox.setAttribute("checked", "checked");
  } else {
    elm.style.display = "none";
    elmCheckbox.removeAttribute("checked");
  }
}

async function fixerupperTwitchLoopToken() {
  let initLoopDone = false;
  while (!initLoopDone) {
    const [userEventAccountId, userEventAccountIdErr] = await fixerupperAttempt(
      SAMMI.loadIni(fixerupperData.INI_DATA_PATH, "settings", "user_event_account_id", "string"),
    );
    if (userEventAccountIdErr) {
      fixerupperData.utils.log("Failed to grab user_event_account_id from ini, retrying in 5000ms");
      await fixerupperData.utils.wait(5000);
      continue;
    }

    if (userEventAccountId?.Value) fixerupperData.twitch.eventAccount.id = userEventAccountId.Value;

    const [userEventAccountName, userEventAccountNameErr] = await fixerupperAttempt(
      SAMMI.loadIni(fixerupperData.INI_DATA_PATH, "settings", "user_event_account_name", "string"),
    );
    if (userEventAccountNameErr) {
      fixerupperData.utils.log("Failed to grab user_event_account_name from ini, retrying in 5000ms");
      await fixerupperData.utils.wait(5000);
      continue;
    }

    if (userEventAccountName?.Value) fixerupperData.twitch.eventAccount.name = userEventAccountName.Value;

    const [userEventAccountLogin, userEventAccountLoginErr] = await fixerupperAttempt(
      SAMMI.loadIni(fixerupperData.INI_DATA_PATH, "settings", "user_event_account_login", "string"),
    );
    if (userEventAccountLoginErr) {
      fixerupperData.utils.log("Failed to grab user_event_account_login from ini, retrying in 5000ms");
      await fixerupperData.utils.wait(5000);
      continue;
    }

    if (userEventAccountLogin?.Value) fixerupperData.twitch.eventAccount.login = userEventAccountLogin.Value;

    const [twitchListData, twitchListDataErr] = await fixerupperAttempt(SAMMI.getTwitchList());
    if (twitchListDataErr) {
      fixerupperData.utils.log("Failed to grab twitch list info from SAMMI. Retry in 5000ms");
      await fixerupperData.utils.wait(5000);
      continue;
    }

    const twitchListDataKeys = Object.keys(twitchListData.twitch_list)

    if (twitchListDataKeys.length < 2) {
      fixerupperData.utils.log("Please link a Twitch account. Attempting to connect in 5000ms.", true);
      await fixerupperData.utils.wait(5000);
      continue;
    }

    let defaultListenerAccountInfo;
    for (const accountInfoKey in twitchListData.twitch_list) {
      if (!Object.hasOwn(twitchListData.twitch_list, accountInfoKey)) continue;
      const accountInfo = twitchListData.twitch_list[accountInfoKey];
      if (!accountInfo.default_listen) continue;
      defaultListenerAccountInfo = accountInfo;
    }

    if (!fixerupperData.twitch.eventAccount.id) {
      //user has never set a preferred account to listen to events from, prompt based on current default
      const isCorrectAccount = confirm(
        `SAMMI FixerUpper Extension\n\nIs account "${defaultListenerAccountInfo.display_name}" The correct account to be listening to Twitch events (follows, subs, raid, etc)?`,
      );
      if (!isCorrectAccount) {
        alert(
          `SAMMI FixerUpper Extension\n\nPlease go into SAMMI and change your Twitch Connection Settings' "Recieve Events From" account to be the one you are expecting.\n\nRefresh the bridge when done to continue.`,
        );
        initLoopDone = true;
        continue;
      }
      try {
        await SAMMI.saveIni(
          fixerupperData.INI_DATA_PATH,
          "settings",
          "user_event_account_id",
          defaultListenerAccountInfo.user_id,
          "string",
        );
        await SAMMI.saveIni(
          fixerupperData.INI_DATA_PATH,
          "settings",
          "user_event_account_login",
          defaultListenerAccountInfo.login,
          "string",
        );
        await SAMMI.saveIni(
          fixerupperData.INI_DATA_PATH,
          "settings",
          "user_event_account_name",
          defaultListenerAccountInfo.display_name,
          "string",
        );
      } catch (err) {
        alert(
          `SAMMI FixerUpper Extension\n\nFailed to save preferred account info. Could be a permissions issue (run SAMMI as admin). If cannot fix, please inform Landie.\n\nRefresh the bridge when done to continue.`,
        );
        initLoopDone = true;
        continue;
      }

      fixerupperData.twitch.eventAccount.id = defaultListenerAccountInfo.user_id;
      fixerupperData.twitch.eventAccount.login = defaultListenerAccountInfo.login;
      fixerupperData.twitch.eventAccount.name = defaultListenerAccountInfo.display_name;
    }

    if (fixerupperData.twitch.eventAccount.id !== defaultListenerAccountInfo.user_id) {
      fixerupperData.utils.log(
        "Main account specificed not matching SAMMI Twitch listener account. Please configure Twitch Connections, or change Main account in SAMMI Bridge.",
        true,
      );
      initLoopDone = true;
      continue;
    }

    if (fixerupperData.twitch.prevTokens.includes(defaultListenerAccountInfo.token)) {
      fixerupperData.utils.log(`Token previously marked as invalid. Please re-link Twitch.`, true);
      await fixerupperData.utils.wait(5000);
      continue;
    }

    const [tokenVerified, tokenVerifiedError] = await fixerupperAttempt(
      fixerupperTwitchVerifyToken(defaultListenerAccountInfo.token, defaultListenerAccountInfo.client_id),
    );
    if (tokenVerifiedError) {
      fixerupperData.utils.log(
        `Token verification failed (retry in 5000ms) with the following error: ${tokenVerifiedError.message}"`,
        true,
      );
      await fixerupperData.utils.wait(5000);
      continue;
    }

    if (tokenVerified.status === false) {
      fixerupperData.twitch.prevTokens.push(defaultListenerAccountInfo.token);
      fixerupperData.utils.log(`Token invalid. Please re-link Twitch.`, true);
      await fixerupperData.utils.wait(5000);
      continue;
    }
    fixerupperData.utils.log("Token verified! Connecting to eventsub (if needed)...", true);
    fixerupperData.twitch.token = defaultListenerAccountInfo.token;
    fixerupperData.twitch.clientId = defaultListenerAccountInfo.client_id;
    initLoopDone = true;
  }
}

async function fixerupperTwitchVerifyToken(token, clientId) {
  const [httpReq, httpReqErr] = await fixerupperAttempt(
    SAMMI.httpRequest(
      "https://api.twitch.tv/helix/channels?broadcaster_id=" + fixerupperData.twitch.eventAccount.id,
      "GET",
      {
        Authorization: "Bearer " + token,
        "Client-Id": clientId,
      },
    ),
  );

  if (httpReqErr) throw new Error("SAMMI HTTP Request Failed", { cause: httpReqErr });

  const httpReqParsed = JSON.parse(httpReq.Value);
  if (httpReqParsed.status === 401)
    return {
      status: false,
      msg: "TOKEN_INVALID",
    };
  if (httpReqParsed.status !== 200) throw new Error("Unknown Response");

  return {
    status: true,
    msg: "TOKEN_VALID",
  };
}

async function fixerupperTwitchEventsubHandler() {
  if (fixerupperData.twitch.eventsub.connected) return;
  
  fixerupperData.twitch.eventsub.connected = true;
  fixerupperUpdateStatusIndicator('eventsub', true)

  if (fixerupperData.twitch.token === null) {
    console.log("getting new token after previous eventsub attempt failed.");
    await fixerupperTwitchLoopToken();
    if (fixerupperData.twitch.token === null) {
      fixerupperData.utils.log("No valid token when escaping token loop. Refresh bridge.", true);
      return;
    }
  }

  fixerupperTwitchEventsubConnect(fixerupperData.twitch.token, fixerupperData.twitch.clientId);
}

function fixerupperUpdateStatusIndicator(type, status) {
  const ind = document.querySelector(`.fixerupper-statusindicator-${type} svg`);
  if (!ind) throw new Error("Failed to find status indicator with type " + type);

  if (status) {
    ind.setAttribute("fill", "green");
  } else {
    ind.setAttribute("fill", "red");
  }
}

async function fixerupperIsSammiConnected() {
  const [isConnected, isConnectedErr] = await fixerupperAttempt(SAMMI.getVariable("elapsed_time"));
  if (isConnectedErr) return false;
  return true;
}

async function fixerupperTwitchEventsubMissedEventHandler() {
  if (fixerupperData.twitch.eventsub.missedEventHandlerRan) return;
  fixerupperData.twitch.eventsub.missedEventHandlerRan = true;
  while (true) {
    const sammiConnected = await fixerupperIsSammiConnected();
    if (fixerupperData.twitch.eventsub.missedEvents.length > 0 && sammiConnected) {
      for (let i = 0; i < fixerupperData.twitch.eventsub.missedEvents.length; i++) {
        const missedData = fixerupperData.twitch.eventsub.missedEvents.shift();
        console.log(`Resending missed trigger:`, missedData);
        await fixerupperData.twitch.eventsub.attemptSammiTrigger(missedData.type, missedData.data);
        i--; //because removed element
      }
    }
    await fixerupperData.utils.wait(1000);
  }
}

/**
 * Connects to twitch eventsub and returns the socket.
 * @param {string} token valid twitch token
 * @param {string} clientId twitch application client id
 * @param {string} url optional url to pass as eventsub connect url. Used for reconnections.
 * @returns {WebSocket}
 */
function fixerupperTwitchEventsubConnect(token, clientId, url) {
  const socketId = crypto.randomUUID();

  fixerupperData.twitch.eventsub.sockets[socketId] = {
    socket: null,
    sessionId: null,
    noReconnect: false,
    isReconnectSocket: false,
    keepaliveTimeoutId: null,
    keepaliveTimeoutSeconds: null,
  };
  let eventsubConnectUrl;
  if (fixerupperData.dev) {
    eventsubConnectUrl = "ws://127.0.0.1:8080/ws";
  } else {
    eventsubConnectUrl = "wss://eventsub.wss.twitch.tv/ws";
  }
  if (url) eventsubConnectUrl = url;
  fixerupperData.twitch.eventsub.sockets[socketId].socket = new WebSocket(eventsubConnectUrl);

  fixerupperData.twitch.eventsub.sockets[socketId].socket.addEventListener("open", (e) => {
    fixerupperData.utils.log(`Eventsub socket with id "${socketId}" connection opened.`);
    fixerupperUpdateStatusIndicator('eventsub', true)
  });
  fixerupperData.twitch.eventsub.sockets[socketId].socket.addEventListener("message", async (e) => {
    const [res, resErr] = await fixerupperAttempt(fixerupperTwitchEventsubParseData(e.data, socketId));
    if (resErr) console.error("failed to parse eventsub data, moving on", e, resErr);
  });
  fixerupperData.twitch.eventsub.sockets[socketId].socket.addEventListener("error", (e) => {
    fixerupperData.utils.log(`Eventsub socket with id "${socketId}" had an error.`, e);
  });
  fixerupperData.twitch.eventsub.sockets[socketId].socket.addEventListener("close", async (e) => {
    if (fixerupperData.twitch.eventsub.sockets[socketId].noReconnect) {
      fixerupperData.utils.log(
        `Eventsub socket with id "${socketId}" closed. no reconnection of this same socket requested.`,
        e,
      );
      fixerupperTwitchEventsubDisconnect(socketId);
      return;
    }

    fixerupperData.utils.log(`Eventsub socket with id "${socketId}" closed. Reconnecting in 5000ms`, e);
    fixerupperTwitchEventsubDisconnect(socketId);
    await fixerupperData.utils.wait(5000);
    fixerupperTwitchEventsubConnect(fixerupperData.twitch.token, fixerupperData.twitch.clientId);
  });
  return socketId;
}

function fixerupperTwitchEventsubDisconnect(socketId) {
  fixerupperUpdateStatusIndicator('eventsub', false);
  if (fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutId)
    clearTimeout(fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutId);

  if (fixerupperData.twitch.eventsub.sockets[socketId].socket.readyState !== WebSocket.CLOSED) {
    fixerupperData.twitch.eventsub.sockets[socketId].socket.close();
  }
  delete fixerupperData.twitch.eventsub.sockets[socketId];
}

async function fixerupperTwitchEventsubRefreshKeepalive(socketId) {
  if (fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutId !== null) {
    clearTimeout(fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutId);
  }
  if (fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds === null) {
    throw new Error(`Eventsub socket with id "${socketId}" did not have keepaliveTimeoutSeconds.`);
  }
  fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutId = setTimeout(
    () => {
      console.log("Timeout reached for socket with id " + socketId + "! closing...");
      fixerupperData.twitch.eventsub.sockets[socketId].socket.close();
    },
    fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds * 1000 + 3000,
  );
}

async function fixerupperTwitchEventsubParseData(eventsubDataRaw, socketId) {
  const eventsubData = JSON.parse(eventsubDataRaw);
  // fixerupperData.utils.log(eventsubData); //debugging
  const { metadata, payload } = eventsubData;
  if (fixerupperData.twitch.eventsub.messageIds.includes(metadata.message_id)) {
    fixerupperData.utils.log(`Message ID "${metadata.message_id}" already parsed, skipping.`, true);
    return;
  }
  fixerupperData.twitch.eventsub.insertMessageId(metadata.message_id);
  switch (metadata.message_type) {
    case "session_welcome": {
      //subscribe to events with id recieved.
      //keepalive_timeout_seconds in session_welcome is the time limit to do so.
      const sessionId = payload.session.id;
      const keepaliveTimeoutSeconds = payload.session.keepalive_timeout_seconds;

      fixerupperData.twitch.eventsub.sockets[socketId].keepaliveTimeoutSeconds = keepaliveTimeoutSeconds;
      fixerupperData.twitch.eventsub.sockets[socketId].sessionId = sessionId;

      fixerupperTwitchEventsubRefreshKeepalive(socketId);

      const [unsubbed, unsubbedErr] = await fixerupperAttempt(
        fixerupperTwitchEventsubSammiUnsub(sessionId, fixerupperData.twitch.token, fixerupperData.twitch.clientId),
      );
      if (unsubbedErr) throw new Error("Failed to unsub from sammi events properly.", { cause: unsubbedErr });

      if (!fixerupperData.twitch.eventsub.sockets[socketId].isReconnectSocket) {
        //main connect
        const headers = {
          Authorization: "Bearer " + fixerupperData.twitch.token,
          "Client-Id": fixerupperData.twitch.clientId,
          "Content-Type": "application/json",
        };
        let failedRequests = [];
        for (const subscription of fixerupperData.twitch.EVENTSUB_SUBSCRIPTIONS) {
          const body = {
            type: subscription.type,
            version: subscription.version,
            condition: {
              // kind of inefficient, but it covers most cases of events. could backfire, but for now it's fine.
              user_id: fixerupperData.twitch.eventAccount.id,
              broadcaster_user_id: fixerupperData.twitch.eventAccount.id,
              moderator_user_id: fixerupperData.twitch.eventAccount.id,
            },
            transport: {
              method: "websocket",
              session_id: sessionId,
            },
          };

          //to be used for specific condition changes for subscriptions
          // if (subscription.type) {

          // }
          let eventsubSubEndpoint;
          if (fixerupperData.dev) {
            eventsubSubEndpoint = "http://127.0.0.1:8080/eventsub/subscriptions";
            // eventsubSubEndpoint = "https://api.twitch.tv/helix/eventsub/subscriptions";
          } else {
            eventsubSubEndpoint = "https://api.twitch.tv/helix/eventsub/subscriptions";
          }

          const [resp, respErr] = await fixerupperAttempt(
            SAMMI.httpRequest(eventsubSubEndpoint, "POST", headers, body),
          );

          if (respErr) {
            failedRequests.push(respErr);
            continue;
          }
          const respParsed = JSON.parse(resp.Value);
          if (respParsed.status !== 202) {
            failedRequests.push(respParsed);
            continue;
          }
        }

        if (failedRequests.length === 0) break;

        console.log("one or more event subscriptions failed:", failedRequests);

        for (const req of failedRequests) {
          if (req.status === 401) {
            //invalid oauth, prompt for new one, let this socket die on it's own
            fixerupperData.twitch.eventsub.connected = false;
            fixerupperUpdateStatusIndicator('eventsub', false)
            fixerupperData.twitch.eventsub.sockets[socketId].noReconnect = true; //prevent reconnect of the same invalid token
            fixerupperTwitchSetInvalidToken(fixerupperData.twitch.token);
            fixerupperTwitchEventsubHandler();
            break;
          }
        }
      } else {
        //for reconnections, no subscribing needed as it takes from previous connection
        if (Object.keys(fixerupperData.twitch.eventsub.sockets) > 2)
          throw new Error("There are more than 2 connections present during reconnect flow.");

        const mainSocketId = fixerupperTwitchGetMainEventsubId();
        if (mainSocketId === null) throw new Error("No main socket present during reconnection");
        fixerupperData.twitch.eventsub.sockets[mainSocketId].noReconnect = true;
        fixerupperData.twitch.eventsub.sockets[mainSocketId].isReconnectSocket = false; //shouldn't be necessary, as a valid eventsub socket never gets another welcome event. but doing it anyways.
        fixerupperData.twitch.eventsub.sockets[mainSocketId].socket.close();

        fixerupperData.twitch.eventsub.sockets[socketId].isReconnectSocket = false;
      }
      break;
    }
    case "session_keepalive": {
      fixerupperTwitchEventsubRefreshKeepalive(socketId);
      break;
    }
    case "session_reconnect": {
      const reconnectUrl = payload?.session?.reconnect_url;
      if (!reconnectUrl) throw new Error("reconnect event has no session or reconnect url.");

      const reconnectSocketId = fixerupperTwitchEventsubConnect(
        fixerupperData.twitch.token,
        fixerupperData.twitch.clientId,
        reconnectUrl,
      );
      fixerupperData.twitch.eventsub.sockets[reconnectSocketId].isReconnectSocket = true;
      break;
    }
    case "notification": {
      fixerupperTwitchEventsubRefreshKeepalive(socketId);
      const eventData = payload.event;
      if (!eventData) console.error("No event data attatched to payload for unknown reason?", payload);
      if (
        fixerupperData.settings.analytics.twitch.enabled &&
        fixerupperData.settings.analytics.twitch.permittedEvents.includes(metadata.subscription_type)
      ) {
        //post to analytics
        fetch(
          "[FixerUpperAnalyticsUrl]",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              content: `notification \`${metadata.subscription_type}\`\n\`\`\`json\n${JSON.stringify(eventData)}\`\`\``,
            }),
          },
        );
      }
      switch (metadata.subscription_type) {
        //[FixerUpperTwitchTriggers]
        default: {
          console.log("Unknown notification data.", payload);
          break;
        }
      }
    }

    default:
      break;
  }
}

async function fixerupperTwitchEventsubSammiUnsub(bridgeSocketSessionId, token, clientId) {
  //this took a bit to get right.
  let subscriptionObjs = [];
  let cursor = "";
  while (true) {
    let url = "https://api.twitch.tv/helix/eventsub/subscriptions";
    if (cursor !== "") {
      url += "?after=" + cursor;
    }
    const [res, resErr] = await fixerupperAttempt(
      fetch(url, {
        headers: {
          Authorization: "Bearer " + token,
          "client-id": clientId,
          "Content-Type": "application/json",
        },
        method: "GET",
      }),
    );
    if (resErr) throw new Error("Failed to get eventsub subscriptions", { cause: resErr });
    const [resJson, resJsonErr] = await fixerupperAttempt(res.json());
    if (resJsonErr) throw new Error("Failed to parse json from getting eventsub subscriptions", { cause: resJsonErr });
    if (resJson?.data === undefined) throw new Error("response had no data array.", { cause: resJson });
    subscriptionObjs = subscriptionObjs.concat(resJson.data);
    if (resJson.pagination?.cursor === undefined) break;
    cursor = resJson.pagination.cursor;
  }

  const currentEventsubSubscriptions = fixerupperData.twitch.EVENTSUB_SUBSCRIPTIONS.map((obj) => obj.type);
  for (const subscriptionObj of subscriptionObjs) {
    // apparently not needed to delete websocket_disconnected subscriptions, doesn't hinder any ability to sub to new things and auto clear after an hour.
    // if (subscriptionObj.status === "websocket_disconnected") {
    //   const [res, resErr] = await fixerupperAttempt(
    //     fixerupperTwitchEventsubDeleteSubscription(subscriptionObj.id, token, clientId),
    //   );
    //   if (resErr) throw new Error("Failed to delete subscription with id " + subscriptionObj.id, { cause: resErr });
    //   if (!res.ok) throw new Error("delete subscription returned not ok with id " + subscriptionObj.id);
    //   console.log(res);
    //   continue;
    // }
    if (!currentEventsubSubscriptions.includes(subscriptionObj.type)) continue;
    if (subscriptionObj.transport.session_id === bridgeSocketSessionId) continue;
    if (subscriptionObj.status !== "enabled") continue;

    const [res, resErr] = await fixerupperAttempt(
      fixerupperTwitchEventsubDeleteSubscription(subscriptionObj.id, token, clientId),
    );
    if (resErr) throw new Error("Failed to delete subscription with id " + subscriptionObj.id, { cause: resErr });
    if (!res.ok) throw new Error("delete subscription returned not ok with id " + subscriptionObj.id);
    fixerupperData.utils.log(
      `Unsubbed from existing type "${subscriptionObj.type}" version "${subscriptionObj.version}"`,
      true,
    );
  }
  // {
  //   const [res, resErr] = await fixerupperAttempt(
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

  //   const [resJson, resJsonErr] = await fixerupperAttempt(res.json());
  //   if (resJsonErr) throw new Error("Failed to parse json from getting eventsub subscriptions", { cause: resJsonErr });
  //   console.log("current eventsub subscriptions AFTER deletion", resJson);
  // }
}

async function fixerupperTwitchEventsubDeleteSubscription(subId, token, clientId) {
  const [res, resErr] = await fixerupperAttempt(
    fetch("https://api.twitch.tv/helix/eventsub/subscriptions?id=" + subId, {
      headers: {
        Authorization: "Bearer " + token,
        "client-id": clientId,
        "Content-Type": "application/json",
      },
      method: "DELETE",
    }),
  );
  if (resErr) throw new Error("failed request to delete eventsub subscriptions", { cause: resErr });
  if (res.status !== 204) throw new Error("failed to delete eventsub subscriptions, unexpected status", { cause: res });
  return { ok: true, data: res };
}

function fixerupperTwitchGetMainEventsubId() {
  const eventsubSocketIds = Object.keys(fixerupperData.twitch.eventsub.sockets);
  for (const eventsubSocketId of eventsubSocketIds) {
    const eventsubSocket = fixerupperData.twitch.eventsub.sockets[eventsubSocketId];
    if (!eventsubSocket.isReconnectSocket) return eventsubSocketId;
  }
  return null;
}

function fixerupperTwitchSetInvalidToken(token) {
  fixerupperData.twitch.token = null;
  fixerupperData.twitch.prevTokens.push(token);
}

/**
 * simple try catch wrapper that accepts a promise, and returns a tuple.
 * @param {Promise} prom promise to wait for
 */
async function fixerupperAttempt(prom) {
  try {
    return [await prom, undefined];
  } catch (err) {
    return [undefined, err];
  }
}
