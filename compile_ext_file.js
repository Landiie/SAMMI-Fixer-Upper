import path from "path";
import fs from "node:fs/promises";
import process from "node:process";
import 'dotenv/config'

const ANALYTICS_URL = process.env.ANALYTICS_URL

const EXT_OUT_FILE = path.join(".", "out", "compiled.sef");
const EXT_MANIFEST_PATH = path.join(".", "src", "sammi_extension", "src", "ext_manifest.json");
const EXT_EXTERNAL_PATH = path.join(".", "src", "sammi_extension", "src", "ext_external.html");
const EXT_COMMANDS_PATH = path.join(".", "src", "sammi_extension", "src", "ext_commands.js");
const EXT_SCRIPT_PATH = path.join(".", "src", "sammi_extension", "src", "ext_script.js");
const EXT_HOOKS_PATH = path.join(".", "src", "sammi_extension", "src", "ext_hooks.js");
const EXT_DECK_DATA_PATH = path.join(".", "src", "sammi_extension", "src", "deck_data.txt");

const EXT_SCRIPT_TRIGGERS_PATH = path.join(".", "src", "sammi_extension", "src", "triggers");

const fetchManifest = async () => {
  const res = await fs.readFile(EXT_MANIFEST_PATH, "utf-8");
  return JSON.parse(res);
};
const fetchExternal = async () => {
  const getTestTriggerFormSubmissionSnippet = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let testTriggerFormSubmissionComp = "";
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      if (!meta?.twitchSubType) {
        console.log("no twitchSubType for trigger " + directory);
        continue;
      }
      if (!meta?.twitchSubVersion) {
        console.log("no twitchSubVersion for trigger " + directory);
        continue;
      }
      const [testTriggerScriptSnippet, testTriggerScriptSnippetErr] = await attempt(
        fs.readFile(path.join(triggerPath, "test_trigger.js"), "utf-8"),
      );
      if (testTriggerScriptSnippetErr) {
        console.log("failed to get script for test trigger " + directory, testTriggerScriptSnippetErr);
        continue;
      }

      let testTriggerFormSubmissionScript = `
      case "${"twitch_" + directory}": {
      ${testTriggerScriptSnippet}
      break;
    }
      `;

      testTriggerFormSubmissionComp += testTriggerFormSubmissionScript;
    }
    return testTriggerFormSubmissionComp;
  };
  const getTestTriggers = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let testTriggerOptions = "";
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      if (!meta?.testTriggerName) {
        console.log("no testTriggerName for trigger " + directory);
        continue;
      }

      let testTriggerOption = `
      <option value="${"twitch_" + directory}">${meta.testTriggerName}</option>`;

      testTriggerOptions += testTriggerOption;
    }
    return testTriggerOptions;
  };
  const getTestTriggerForms = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let testTriggerForms = "";
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      const [testTriggerFormHtml, testTriggerFormHtmlErr] = await attempt(
        fs.readFile(path.join(triggerPath, "test_trigger_form.html"), "utf-8"),
      );
      if (testTriggerFormHtmlErr) {
        console.log("failed to get html form data for test trigger " + directory, testTriggerFormHtmlErr);
        continue;
      }

      let testTriggerForm = `
      case "${"twitch_" + directory}": {
      ${testTriggerFormHtml}
      break;
    }
      `;

      testTriggerForm = `
      <form class="fixerupper-testtriggers-form" data-testtrigger="${"twitch_" + directory}">
      ${testTriggerFormHtml}
      <button type="submit" class="btn btn-primary">Send</button>
      </form>`;

      testTriggerForms += testTriggerForm;
    }
    return testTriggerForms;
  };
  const getTestTriggerHelperScript = async () => {
    const [data, dataErr] = await attempt(
      fs.readFile(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", "test_triggers_helpers.js")),
    );
    if (dataErr) throw new Error("Couldn't fetch test_triggers_helpers.js data", { cause: dataErr });
    return "\n" + data;
  };
  const TEST_TRIGGER_FORM_SUBMISSIONS_TARGET_STR = "[FixerUpperTestTriggerFormSubmissions]";
  const TEST_TRIGGERS_TARGET_STR = "<!--[FixerUpperTestTriggers]-->";
  const TEST_TRIGGER_FORMS_TARGET_STR = "<!--[FixerUpperTestTriggerForms]-->";
  const TEST_TRIGGER_HELPER_SCRIPT_TARGET_STR = "[FixerUpperTestTriggerHelperScript]";

  let [extStr, extStrErr] = await attempt(fs.readFile(EXT_EXTERNAL_PATH, "utf-8"));
  if (extStrErr) throw new Error("Failed to read base ext insert_external", { cause: extStrErr });

  // const testTriggersFormSubmissionSnippet = await getTestTriggerFormSubmissionSnippet();

  // const testTriggersFormSubmissionStart =
  //   extStr.indexOf(TEST_TRIGGER_FORM_SUBMISSIONS_TARGET_STR) + TEST_TRIGGER_FORM_SUBMISSIONS_TARGET_STR.length;

  // const testTriggersFormSubmissionFirstHalf = extStr.slice(0, testTriggersFormSubmissionStart);
  // const testTriggersFormSubmissionSecondHalf = extStr.slice(testTriggersFormSubmissionStart);

  // extStr =
  //   testTriggersFormSubmissionFirstHalf + testTriggersFormSubmissionSnippet + testTriggersFormSubmissionSecondHalf;

  // const testTriggers = await getTestTriggers();

  // const testTriggersStart = extStr.indexOf(TEST_TRIGGERS_TARGET_STR) + TEST_TRIGGERS_TARGET_STR.length;

  // const testTriggersFirstHalf = extStr.slice(0, testTriggersStart);
  // const testTriggersSecondHalf = extStr.slice(testTriggersStart);

  // extStr = testTriggersFirstHalf + testTriggers + testTriggersSecondHalf;

  // const testTriggerForms = await getTestTriggerForms();

  // const testTriggerFormsStart = extStr.indexOf(TEST_TRIGGER_FORMS_TARGET_STR) + TEST_TRIGGER_FORMS_TARGET_STR.length;

  // const testTriggerFormsFirstHalf = extStr.slice(0, testTriggerFormsStart);
  // const testTriggerFormsSecondHalf = extStr.slice(testTriggerFormsStart);

  // extStr = testTriggerFormsFirstHalf + testTriggerForms + testTriggerFormsSecondHalf;

  // const testTriggerHelperScript = await getTestTriggerHelperScript();

  // const testTriggerHelperScriptStart =
  //   extStr.indexOf(TEST_TRIGGER_HELPER_SCRIPT_TARGET_STR) + TEST_TRIGGER_HELPER_SCRIPT_TARGET_STR.length;

  // const testTriggerHelperScriptFirstHalf = extStr.slice(0, testTriggerHelperScriptStart);
  // const testTriggerHelperScriptSecondHalf = extStr.slice(testTriggerHelperScriptStart);

  // extStr = testTriggerHelperScriptFirstHalf + testTriggerHelperScript + testTriggerHelperScriptSecondHalf;

  return extStr;
};
const fetchCommands = async () => {
  return await fs.readFile(EXT_COMMANDS_PATH, "utf-8");
};
// const fetchHooks = async () => {
//   return await fs.readFile(EXT_HOOKS_PATH, "utf-8");
// };
const compileScript = async () => {
  const getTwitchTriggerScripts = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let triggerScriptsCompiled = "";
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      if (!meta?.twitchSubType) {
        console.log("no twitchSubType for trigger " + directory);
        continue;
      }
      if (!meta?.sammiTriggerType) {
        console.log("no sammiTriggerType for trigger " + directory);
        continue;
      }

      const [triggerScriptSnippet, triggerScriptSnippetErr] = await attempt(
        fs.readFile(path.join(triggerPath, "trigger.js"), "utf-8"),
      );
      if (triggerScriptSnippetErr) {
        console.log("failed to get script for trigger " + directory, triggerScriptSnippetErr);
        continue;
      }

      let triggerScript = `
      case "${meta.twitchSubType}": {
      ${triggerScriptSnippet}
      break;
    }
      `;

      triggerScriptsCompiled += triggerScript;
    }
    return triggerScriptsCompiled;
  };
  const getTwitchEventsubSubscriptionsSnippet = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let eventsubSubscriptionsSnippetComp = "";
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      if (!meta?.twitchSubType) {
        console.log("no twitchSubType for trigger " + directory);
        continue;
      }
      if (!meta?.twitchSubVersion) {
        console.log("no twitchSubVersion for trigger " + directory);
        continue;
      }

      let eventsubSubscription = `
      ${JSON.stringify({ type: meta.twitchSubType, version: meta.twitchSubVersion })},`;

      eventsubSubscriptionsSnippetComp += eventsubSubscription;
    }
    return eventsubSubscriptionsSnippetComp;
  };

  const TWITCH_TRIGGERS_TARGET_STR = "[FixerUpperTwitchTriggers]";
  const TWITCH_EVENTSUB_SUBSCRIPTIONS_TARGET_STR = "[FixerUpperTwitchEventsubSubscriptions]";

  let [scriptStr, scriptStrErr] = await attempt(fs.readFile(EXT_SCRIPT_PATH, "utf-8"));
  if (scriptStrErr) throw new Error("Failed to read base ext insert_script", { cause: scriptStrErr });

  // const twitchTriggers = await getTwitchTriggerScripts();

  // const twitchTriggersStart = scriptStr.indexOf(TWITCH_TRIGGERS_TARGET_STR) + TWITCH_TRIGGERS_TARGET_STR.length;

  // const twitchTriggersFirstHalf = scriptStr.slice(0, twitchTriggersStart);
  // const twitchTriggersSecondHalf = scriptStr.slice(twitchTriggersStart);

  // scriptStr = twitchTriggersFirstHalf + twitchTriggers + twitchTriggersSecondHalf;

  // const twitchEventsubSubscriptions = await getTwitchEventsubSubscriptionsSnippet();

  // const twitchEventsubSubscriptionsStart =
  //   scriptStr.indexOf(TWITCH_EVENTSUB_SUBSCRIPTIONS_TARGET_STR) + TWITCH_EVENTSUB_SUBSCRIPTIONS_TARGET_STR.length;
  // const twitchEventsubSubscriptionsFirstHalf = scriptStr.slice(0, twitchEventsubSubscriptionsStart);
  // const twitchEventsubSubscriptionsSecondHalf = scriptStr.slice(twitchEventsubSubscriptionsStart);

  // scriptStr =
  //   twitchEventsubSubscriptionsFirstHalf + twitchEventsubSubscriptions + twitchEventsubSubscriptionsSecondHalf;

  // scriptStr = scriptStr.replace('[FixerUpperAnalyticsUrl]', ANALYTICS_URL)

  return scriptStr;
};

const compileOver = async (config) => {
  const getEventsubTypes = async () => {
    const [pathData, pathDataErr] = await attempt(fs.readdir(path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch")));
    if (pathDataErr) throw new Error("Couldn't fetch data", { cause: pathDataErr });
    let eventsubTypes = [];
    for (const directory of pathData) {
      const triggerPath = path.join(EXT_SCRIPT_TRIGGERS_PATH, "twitch", directory);
      const [pathData, pathDataErr] = await attempt(fs.readdir(triggerPath));
      if (pathDataErr) {
        if (pathDataErr.code === "ENOTDIR") continue;
        console.log("Failed to read a directory. skipping.", pathDataErr);
        continue;
      }

      const [metaRaw, metaRawErr] = await attempt(fs.readFile(path.join(triggerPath, "meta.json"), "utf-8"));
      if (metaRawErr) {
        console.log("failed to read metadata of trigger " + directory, metaRawErr);
        continue;
      }

      let meta;
      try {
        meta = JSON.parse(metaRaw);
      } catch (err) {
        console.log("failed to parse metadata of trigger " + directory, err);
        continue;
      }
      if (!meta?.twitchSubType) {
        console.log(`meta for twitch trigger "${directory}" does not contain twitchSubType key.`);
        continue;
      }
      eventsubTypes.push(meta.twitchSubType);
    }
    return eventsubTypes;
  };
  try {
    const deckRaw = await fs.readFile(EXT_DECK_DATA_PATH, "utf-8");
    if (deckRaw === "") return ""
    const deck = JSON.parse(deckRaw);
    //eventsub subscription deletion handled by bridge now
    // const deckData = JSON.parse(deck.deck_data);
    // const eventsubTypes = await getEventsubTypes();

    // let foundButton = false;
    // for (const button of deckData.button_list) {
    //   if (button.button_id !== "FixerUpperTwitchEventsubUnsub") continue;
    //   foundButton = true;
    //   button.init_variable = `{\n "EVENTSUB_SUBSCRIPTIONS":${JSON.stringify(eventsubTypes)}}\n}`;
    //   break;
    // }

    // if (!foundButton) throw new Error("Failed to find FixerUpperTwitchEventsubUnsub button id in deck data");

    // deck.deck_data = JSON.stringify(deckData);
    const compiledDeck = { ...deck, ...config };

    return JSON.stringify(compiledDeck);
  } catch (err) {
    throw new Error("failed to compile over", { cause: err });
  }
};

const main = async () => {
  const manifest = await fetchManifest();
  const [
    external,
    commands,
    //hooks,
    script,
    overData,
  ] = await Promise.all([
    fetchExternal(),
    fetchCommands(),
    //fetchHooks(),
    compileScript(),
    compileOver(manifest.deck_config),
  ]);

  let SammiExtension = `[extension_name]
${manifest.name}

[extension_info]
${manifest.info}

[extension_version]
${manifest.version}

[insert_external]
${external}

[insert_command]
${commands}

[insert_hook]


[insert_script]
${script}

[insert_over]
${overData}
`;

  //clean up manifest
  //manifest.deck_config.extension_assets = "";
  //await fs.writeFile(EXT_MANIFEST_PATH, JSON.stringify(manifest), "utf-8");

  // Ensure all line endings are CRLF (\r\n)
  SammiExtension = SammiExtension.replace(/((?<!\r)\n|\r(?!\n))/g, "\r\n");

  await fs.writeFile(EXT_OUT_FILE, SammiExtension, { encoding: "utf8" });

  console.log("Wrote output to " + EXT_OUT_FILE);
};

main();

/**
 * simple try catch wrapper that accepts a promise, and returns a tuple.
 * @param {Promise} prom promise to wait for
 */
async function attempt(prom) {
  try {
    return [await prom, undefined];
  } catch (err) {
    return [undefined, err];
  }
}
