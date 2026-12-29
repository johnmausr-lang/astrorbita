process.env.LOCAL_PREVIEW = "1";
require("./api/game").listen(3000, "127.0.0.1");
