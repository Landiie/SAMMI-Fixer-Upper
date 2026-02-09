console.log("Twitch - Follow test trigger ran", formData);
fixerupperData.utils.log(`"Twitch - Follow" test trigger ran`, true)

let user = {};
if (formData.user_name !== "") {
  //get twitch info on user
  let userInfo;
  try {
    userInfo = await getTwitchUserInfo(formData.user_name);
  } catch (err) {
    throw new Error(`failed getting info for user "${formData.user_name}".`, {
      cause: err,
    });
  }
  console.log(userInfo);
  if (userInfo?.id === undefined) throw new Error("userInfo is empty");

  user.user_id = userInfo.id;
  user.user_name = userInfo.login;
  user.display_name = userInfo.display_name;
} else {
  //pull random data from predefined users
  user = getRandomTwitchUserEssentials();
}

const date = new Date().toISOString();

SAMMI.trigger(6, {
  trigger_data: {
    user_name: user.user_name,
    raw_data: {
      user_id: user.user_id,
      user_login: user.user_name,
      user_name: user.display_name,
      followed_at: date,
      broadcaster_user_id: fixerupperData.twitch.eventAccount.id,
      broadcaster_user_login: fixerupperData.twitch.eventAccount.login,
      broadcaster_user_name: fixerupperData.twitch.eventAccount.name,
    },
    display_name: user.display_name,
    user_id: user.user_id,
    followed_at: date,
  },
});
