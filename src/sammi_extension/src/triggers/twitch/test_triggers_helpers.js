const TWITCH_USERS_ESSENTIALS = [
  { user_id: "78949799", user_name: "landie", display_name: "Landie" },
  { user_id: "21202346", user_name: "xeokn", display_name: "Xeokn" },
  { user_id: "144528024", user_name: "mxpuffin", display_name: "mxpuffin" },
  { user_id: "72573038", user_name: "wolbee", display_name: "wolbee" },
  { user_id: "125959963", user_name: "digi_bunny", display_name: "Digi_Bunny" },
  { user_id: "76159058", user_name: "cyanidesugar", display_name: "cyanidesugar" },
];

const getTwitchUserInfo = async (username) => {
  let httpReq;
  try {
    httpReq = await SAMMI.httpRequest("https://api.twitch.tv/helix/users?login=" + username, "GET", {
      Authorization: "Bearer " + fixerupperData.twitch.token,
      "Client-Id": fixerupperData.twitch.clientId,
    });
  } catch (err) {
    throw new Error("SAMMI HTTP Request Failed", { cause: err });
  }

  let httpReqParsed;
  try {
    httpReqParsed = JSON.parse(httpReq.Value);
  } catch (err) {
    throw new Error("Failed to parse response from SAMMI", { cause: err });
  }

  if (httpReqParsed.status === 401) throw new Error("Token invalid", { cause: httpReqParsed });
  if (httpReqParsed.status !== 200) throw new Error("Unknown Response");

  let data;
  try {
    data = JSON.parse(httpReqParsed.response);
  } catch (err) {
    throw new Error("Failed to parse parsed response from SAMMI", { cause: err });
  }
  return data.data[0];
};

const getRandomTwitchUserEssentials = () => {
  return TWITCH_USERS_ESSENTIALS[Math.floor(Math.random() * TWITCH_USERS_ESSENTIALS.length)];
};

const getSammiConnected = async () => {
  try {
    const res = await SAMMI.getVariable("elapsed_time");
    return true;
  } catch (err) {
    return false;
  }
};
