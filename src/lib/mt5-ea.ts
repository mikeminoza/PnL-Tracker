/**
 * Source of the MetaTrader 5 Expert Advisor. `npm run ea:build` compiles it once into
 * `public/LotlingSync.ex5`, the file everyone downloads; the app also offers the source itself.
 * Both have this Supabase project's address and publishable key filled in. The sync key is filled in
 * only for the source download that goes with a key just created in the app.
 *
 * Connecting: with no sync key, the EA asks the server for a code (mt5_pair_start), shows it on the
 * chart, and checks every 3 seconds (mt5_pair_poll) until the code has been typed into the app. It
 * then saves the sync key it gets in MQL5\Files\Lotling\key-<login>.txt, one per MT5 account.
 *
 * Syncing, every CheckEverySeconds:
 *   1. Finds positions with a closing deal since its last successful sync
 *      (the first run looks back HistoryDays days).
 *   2. Skips positions that are still open, so partial closes wait.
 *   3. Adds each position up from its deals: volume-weighted entry and exit,
 *      the stop on the opening deal, and profit + commission + swap + fee.
 *   4. Sends them, 200 at a time, to the mt5_ingest database function, which
 *      checks the sync key and skips positions the account already has.
 *   5. With nothing to send, checks in every 5 minutes with an empty list, so a
 *      terminal disconnected in the app finds out and shows a new code.
 *
 * It never places, changes or closes trades, and only runs in MT5 for desktop
 * (or on a MetaQuotes VPS): the MT5 phone apps can't run Expert Advisors.
 *
 * The template is MQL5: ASCII only, and nothing that a JavaScript template literal would read.
 */
const TEMPLATE = String.raw`//+------------------------------------------------------------------+
//| Lotling Sync                                                      |
//| Sends your closed MetaTrader 5 positions to the Lotling app.      |
//|                                                                   |
//| DESKTOP ONLY: runs in MetaTrader 5 for Windows or Mac, or on a    |
//| MetaQuotes VPS. The MT5 phone apps can't run Expert Advisors.     |
//|                                                                   |
//| To connect, drag it onto any chart and type the code it shows     |
//| into the app: Account > Connect MetaTrader 5.                     |
//|                                                                   |
//| It never places, changes or closes trades. It only reads your     |
//| account history and sends closed positions to your journal.       |
//+------------------------------------------------------------------+
#property copyright   "Lotling"
#property version     "2.10"
#property description "Sends closed positions to your Lotling journal. Drag it onto a chart, then type the code it shows into the app. MT5 desktop only. Never trades."

#define PNL_PROJECT_URL "{{PROJECT_URL}}"
#define PNL_RPC_URL     "{{PROJECT_URL}}/rest/v1/rpc/"
#define PNL_API_KEY     "{{PUBLISHABLE_KEY}}"
#define PNL_BATCH       200
#define PNL_PAIR_EVERY  3            // seconds between checks while a code is on the chart
#define PNL_CHECK_IN    300          // seconds between check-ins when there's nothing new to send
#define PNL_RETRY_AFTER 60           // seconds to wait after the server refuses to make a code
#define PNL_PREFIX      "Lotling."   // names of this EA's chart objects

input string SyncKey           = "{{SYNC_KEY}}"; // Sync key (leave blank to connect with a code)
input int    HistoryDays       = 365;            // How far back to send on the first run
input int    CheckEverySeconds = 30;             // How often to look for newly closed positions

string   g_key       = "";   // the sync key in use: from the inputs, or from this account's key file
long     g_login     = 0;    // the account g_key belongs to
string   g_code      = "";   // the code on the chart while connecting
string   g_secret    = "";   // the secret that goes with it (kept in memory only)
datetime g_lastCheck = 0;    // when the server last accepted a send or a check-in
int      g_timer     = 0;    // the timer's current period, in seconds

//+------------------------------------------------------------------+
int OnInit()
  {
   if(SyncKey != "" && StringLen(SyncKey) < 20)
     {
      Alert("Lotling: the SyncKey input doesn't look like a sync key. Leave it blank to connect with a code.");
      return(INIT_PARAMETERS_INCORRECT);
     }
   Print("Lotling: started. This EA never places, changes or closes trades.");
   Comment("Lotling: starting...");
   SetTimer(PNL_PAIR_EVERY);
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   g_timer = 0;
   ClearLabels();
   Comment("");
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   Tick();
  }

//+------------------------------------------------------------------+
//| Connects this account if it isn't yet, otherwise syncs it.        |
//+------------------------------------------------------------------+
void Tick()
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(login == 0 || !TerminalInfoInteger(TERMINAL_CONNECTED))
     {
      Comment("Lotling: waiting for MT5 to connect to your account.");
      return;
     }
   if(login != g_login)
     {
      // First run, or MT5 switched accounts: each account connects on its own.
      g_login = login;
      g_key = "";
      g_lastCheck = 0;
      ForgetCode();
     }
   if(g_key == "")
     {
      if(SyncKey != "")
         g_key = SyncKey;
      else
         g_key = LoadKey(login);
     }
   if(g_key == "")
     {
      Pair(login);
      return;
     }
   SetTimer(SyncPeriod());
   Sync(login);
  }

//+------------------------------------------------------------------+
//| Shows a code on the chart and waits for it to be typed in.        |
//+------------------------------------------------------------------+
void Pair(const long login)
  {
   string reply;
   int    status;
   SetTimer(PNL_PAIR_EVERY);

   // Another copy of this EA in this terminal may have connected the account meanwhile.
   string saved = LoadKey(login);
   if(saved != "")
     {
      Connected(login, saved);
      return;
     }

   if(g_secret == "")
     {
      string body = "{\"p_login\":" + IntegerToString(login) +
                    ",\"p_server\":\"" + Escape(AccountInfoString(ACCOUNT_SERVER)) + "\"}";
      status = Call("mt5_pair_start", body, reply);
      if(status == -1)
         return;   // Call has said why on the chart
      if(status != 200)
        {
         ShowProblem(status, reply);
         SetTimer(PNL_RETRY_AFTER);
         return;
        }
      g_code   = JsonString(reply, "code");
      g_secret = JsonString(reply, "secret");
      if(StringLen(g_code) != 8 || StringLen(g_secret) != 64)
        {
         ForgetCode();
         Comment("Lotling: couldn't get a code. Trying again.");
         return;
        }
      ShowCode();
      Print("Lotling: type code ", Pretty(g_code), " into the Lotling app (Account > Connect MetaTrader 5).");
      return;
     }

   // Changing the chart's symbol or timeframe reloads this EA with its variables kept but its
   // chart objects gone, so put the code back if it isn't there.
   if(ObjectFind(0, PNL_PREFIX + "code") < 0)
      ShowCode();

   status = Call("mt5_pair_poll", "{\"p_secret\":\"" + g_secret + "\"}", reply);
   if(status != 200)
      return;   // keep the code and ask again on the next tick
   string state = JsonString(reply, "status");
   if(state == "paired")
     {
      string key = JsonString(reply, "sync_key");
      if(StringLen(key) < 20)
         return;
      SaveKey(login, key);
      Connected(login, key);
     }
   else
      if(state == "expired")
        {
         ForgetCode();
         Comment("Lotling: the code ran out. Getting a new one.");
        }
  }

//+------------------------------------------------------------------+
void Connected(const long login, const string key)
  {
   g_key = key;
   ForgetCode();
   Print("Lotling: account ", login, " is connected. Sending your closed positions.");
   SetTimer(SyncPeriod());
   Sync(login);
  }

//+------------------------------------------------------------------+
int SyncPeriod()
  {
   return(CheckEverySeconds < 10 ? 10 : CheckEverySeconds);
  }

//+------------------------------------------------------------------+
//| Finds newly closed positions and sends them.                      |
//+------------------------------------------------------------------+
void Sync(const long login)
  {
   string   mark  = "PnLTracker.Synced." + IntegerToString(login);
   datetime now   = TimeCurrent();
   datetime from;
   if(GlobalVariableCheck(mark))
      from = (datetime)(long)GlobalVariableGet(mark) - 3600;   // overlap an hour; the server skips repeats
   else
      from = now - HistoryDays * 86400;

   if(!HistorySelect(from, now + 86400))
     {
      Print("Lotling: couldn't read the account history. Will try again.");
      return;
     }

   // Positions with a closing deal in the window. Collected first, because reading
   // each position's deals below replaces the selected history.
   ulong positions[];
   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0)
         continue;
      long entry = HistoryDealGetInteger(deal, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY && entry != DEAL_ENTRY_INOUT)
         continue;
      ulong position = (ulong)HistoryDealGetInteger(deal, DEAL_POSITION_ID);
      if(position == 0 || Contains(positions, position))
         continue;
      int n = ArraySize(positions);
      ArrayResize(positions, n + 1);
      positions[n] = position;
     }

   string trades[];
   for(int p = 0; p < ArraySize(positions); p++)
     {
      string json;
      if(BuildTrade(positions[p], login, json))
        {
         int n = ArraySize(trades);
         ArrayResize(trades, n + 1);
         trades[n] = json;
        }
     }

   int added = 0;
   int got   = 0;
   for(int start = 0; start < ArraySize(trades); start += PNL_BATCH)
     {
      int stop = start + PNL_BATCH;
      if(stop > ArraySize(trades))
         stop = ArraySize(trades);
      string batch = "";
      for(int k = start; k < stop; k++)
         batch += (k > start ? "," : "") + trades[k];
      if(!Send("[" + batch + "]", got))
         return;   // keep the old mark, so the same positions are tried again next time
      added += got;
     }

   // Nothing to send: check in now and then, so a terminal disconnected in the app finds out.
   if(ArraySize(trades) == 0 && TimeLocal() - g_lastCheck >= PNL_CHECK_IN)
     {
      if(!Send("[]", got))
         return;
     }

   GlobalVariableSet(mark, (double)now);
   if(added > 0)
      Print("Lotling: added ", added, " closed position(s) to your journal.");
   ShowStatus(login);
  }

//+------------------------------------------------------------------+
//| Adds up one position's deals into a trade (as JSON).              |
//+------------------------------------------------------------------+
bool BuildTrade(const ulong position, const long login, string &json)
  {
   if(PositionSelectByTicket(position))
      return(false);   // still open (perhaps partly closed): wait until it's fully closed
   if(!HistorySelectByPosition((long)position))
      return(false);

   string   symbol = "";
   long     openType = -1;
   double   inVolume = 0, inValue = 0, outVolume = 0, outValue = 0;
   double   profit = 0, commission = 0, swap = 0, fee = 0, stopLoss = 0;
   datetime closeTime = 0;

   int deals = HistoryDealsTotal();
   for(int i = 0; i < deals; i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0)
         continue;
      long type = HistoryDealGetInteger(deal, DEAL_TYPE);
      if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
         continue;
      long   entry  = HistoryDealGetInteger(deal, DEAL_ENTRY);
      double volume = HistoryDealGetDouble(deal, DEAL_VOLUME);
      double price  = HistoryDealGetDouble(deal, DEAL_PRICE);
      profit     += HistoryDealGetDouble(deal, DEAL_PROFIT);
      commission += HistoryDealGetDouble(deal, DEAL_COMMISSION);
      swap       += HistoryDealGetDouble(deal, DEAL_SWAP);
      fee        += HistoryDealGetDouble(deal, DEAL_FEE);
      if(symbol == "")
         symbol = HistoryDealGetString(deal, DEAL_SYMBOL);
      if(entry == DEAL_ENTRY_IN)
        {
         if(openType < 0)
           {
            openType = type;
            stopLoss = HistoryDealGetDouble(deal, DEAL_SL);
           }
         inVolume += volume;
         inValue  += volume * price;
        }
      else
        {
         outVolume += volume;
         outValue  += volume * price;
         datetime t = (datetime)HistoryDealGetInteger(deal, DEAL_TIME);
         if(t > closeTime)
            closeTime = t;
        }
     }
   if(openType < 0 || inVolume <= 0 || outVolume <= 0 || symbol == "" || closeTime == 0)
      return(false);

   int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   if(digits <= 0)
      digits = 5;
   double net  = profit + commission + swap + fee;
   double fees = -(commission + fee);
   if(fees < 0)
      fees = 0;
   string day = TimeToString(closeTime, TIME_DATE);   // broker server date, e.g. 2026.11.25
   StringReplace(day, ".", "-");
   // The same moment in UTC, so the journal can date the trade by the trader's own day: the broker's
   // clock (often GMT+2 or GMT+3) can put an evening trade on the next day. The server's offset from
   // UTC, rounded to the quarter hour, comes from the terminal's two clocks.
   long offset   = (long)MathRound((double)(TimeTradeServer() - TimeGMT()) / 900.0) * 900;
   long closedAt = (long)closeTime - offset;

   json = "{\"external_id\":\"mt5:" + IntegerToString(login) + ":" + IntegerToString((long)position) + "\"" +
          ",\"symbol\":\"" + Escape(symbol) + "\"" +
          ",\"side\":\"" + (openType == DEAL_TYPE_BUY ? "long" : "short") + "\"" +
          ",\"quantity\":" + DoubleToString(inVolume, 3) +
          ",\"entry_price\":" + DoubleToString(inValue / inVolume, digits) +
          ",\"exit_price\":" + DoubleToString(outValue / outVolume, digits) +
          ",\"stop_price\":" + DoubleToString(stopLoss, digits) +
          ",\"fees\":" + DoubleToString(fees, 2) +
          ",\"reported_pnl\":" + DoubleToString(net, 2) +
          ",\"closed_on\":\"" + day + "\"" +
          ",\"closed_at\":" + IntegerToString(closedAt) + "}";
   return(true);
  }

//+------------------------------------------------------------------+
//| Posts one batch (or an empty check-in). Returns false to retry.   |
//+------------------------------------------------------------------+
bool Send(const string tradesJson, int &added)
  {
   added = 0;
   string reply;
   int status = Call("mt5_ingest", "{\"p_key\":\"" + Escape(g_key) + "\",\"p_trades\":" + tradesJson + "}", reply);
   if(status == -1)
      return(false);
   if(status < 200 || status >= 300)
     {
      if(JsonString(reply, "code") == "28000")
         KeyRevoked();
      else
        {
         Comment("Lotling: the server refused the update (HTTP " + IntegerToString(status) + "). Trying again.");
         Print("Lotling: the server refused the update (HTTP ", status, "): ", reply);
        }
      return(false);
     }
   g_lastCheck = TimeLocal();

   // The reply looks like {"added": 3, "received": 5}.
   int at = StringFind(reply, "\"added\":");
   if(at >= 0)
     {
      string rest = StringSubstr(reply, at + 8);
      StringTrimLeft(rest);
      added = (int)StringToInteger(rest);
     }
   return(true);
  }

//+------------------------------------------------------------------+
//| The server no longer knows this key: it was disconnected in the   |
//| app. A saved key is dropped, so the next tick shows a new code.   |
//+------------------------------------------------------------------+
void KeyRevoked()
  {
   if(SyncKey != "")
     {
      Comment("Lotling: this sync key was disconnected in the app.\n" +
              "Create a new one there, or clear the SyncKey input to connect with a code.");
      return;
     }
   // Another copy of this EA may already have connected again and saved a newer key: keep that one.
   if(LoadKey(g_login) == g_key)
      DeleteKey(g_login);
   g_key = "";
   g_lastCheck = 0;
   Print("Lotling: this terminal was disconnected in the app. Showing a new code.");
  }

//+------------------------------------------------------------------+
//| POSTs a JSON body to one database function. Returns the HTTP      |
//| status, or -1 when the request didn't get through.                |
//+------------------------------------------------------------------+
int Call(const string fn, const string body, string &reply)
  {
   static bool toldBlocked = false;
   char data[];
   int length = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(data, length - 1);   // drop the closing zero byte
   char   response[];
   string responseHeaders;
   string headers = "Content-Type: application/json\r\napikey: " + PNL_API_KEY + "\r\n";

   ResetLastError();
   int status = WebRequest("POST", PNL_RPC_URL + fn, headers, 15000, data, response, responseHeaders);
   reply = CharArrayToString(response, 0, WHOLE_ARRAY, CP_UTF8);
   if(status == -1)
     {
      int error = GetLastError();
      if(error == 4014)
        {
         Comment("Lotling: MT5 is blocking the connection.\n" +
                 "Open Tools > Options > Expert Advisors, tick 'Allow WebRequest for listed URL'\n" +
                 "and add " + PNL_PROJECT_URL);
         if(!toldBlocked)
            Print("Lotling: MT5 blocked the connection. Open Tools > Options > Expert Advisors, tick ",
                  "'Allow WebRequest for listed URL' and add ", PNL_PROJECT_URL);
         toldBlocked = true;
        }
      else
         Comment("Lotling: can't reach the server (error " + IntegerToString(error) + "). Trying again.");
     }
   return(status);
  }

//+------------------------------------------------------------------+
//| A string value from a flat JSON object, or "" if there's none.    |
//| Enough for the replies this EA reads, which hold no escapes.      |
//+------------------------------------------------------------------+
string JsonString(const string text, const string field)
  {
   int at = StringFind(text, "\"" + field + "\"");
   if(at < 0)
      return("");
   int colon = StringFind(text, ":", at + StringLen(field) + 2);
   if(colon < 0)
      return("");
   int open = StringFind(text, "\"", colon + 1);
   if(open < 0)
      return("");
   // Only spaces may sit between the colon and the quote; anything else means the value isn't a string.
   for(int i = colon + 1; i < open; i++)
      if(StringGetCharacter(text, i) != ' ')
         return("");
   int close = StringFind(text, "\"", open + 1);
   if(close <= open + 1)
      return("");
   return(StringSubstr(text, open + 1, close - open - 1));
  }

//+------------------------------------------------------------------+
//| Key files: one per MT5 account, in MQL5\Files\Lotling.            |
//+------------------------------------------------------------------+
string KeyFile(const long login)
  {
   return("Lotling\\key-" + IntegerToString(login) + ".txt");
  }

//+------------------------------------------------------------------+
string LoadKey(const long login)
  {
   string name = KeyFile(login);
   if(!FileIsExist(name))
      return("");
   int handle = FileOpen(name, FILE_READ | FILE_TXT | FILE_ANSI);
   if(handle == INVALID_HANDLE)
      return("");
   string key = FileReadString(handle);
   FileClose(handle);
   StringTrimLeft(key);
   StringTrimRight(key);
   if(StringLen(key) < 20)
      return("");
   return(key);
  }

//+------------------------------------------------------------------+
void SaveKey(const long login, const string key)
  {
   int handle = FileOpen(KeyFile(login), FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(handle == INVALID_HANDLE)
     {
      Print("Lotling: couldn't save the sync key (error ", GetLastError(), "). MT5 will show a new code after a restart.");
      return;
     }
   FileWriteString(handle, key);
   FileClose(handle);
  }

//+------------------------------------------------------------------+
void DeleteKey(const long login)
  {
   string name = KeyFile(login);
   if(FileIsExist(name) && !FileDelete(name))
      Print("Lotling: couldn't delete the old sync key (error ", GetLastError(), ").");
  }

//+------------------------------------------------------------------+
//| What's on the chart.                                              |
//+------------------------------------------------------------------+
void ShowCode()
  {
   Comment("Lotling: waiting for the code to be typed into the app.");
   Label("code", Pretty(g_code), 70, 28);
   Label("hint", "Enter this code in Lotling: Account > Connect MetaTrader 5", 125, 11);
   Label("note", "Codes last 15 minutes. This EA never places trades.", 150, 9);
  }

//+------------------------------------------------------------------+
void ShowStatus(const long login)
  {
   string when = "not yet";
   if(g_lastCheck > 0)
      when = TimeToString(g_lastCheck, TIME_MINUTES);
   Comment("Lotling: syncing account " + IntegerToString(login) + ", last check " + when);
  }

//+------------------------------------------------------------------+
void ShowProblem(const int status, const string reply)
  {
   static string lastProblem = "";
   ForgetCode();
   string message = JsonString(reply, "message");
   if(status == 404)
      message = "your Lotling database needs the latest update before codes work.";
   if(message == "")
      message = "the server said no (HTTP " + IntegerToString(status) + ").";
   Comment("Lotling: " + message + "\nTrying again in a minute.");
   if(message != lastProblem)
      Print("Lotling: ", message);
   lastProblem = message;
  }

//+------------------------------------------------------------------+
void ForgetCode()
  {
   g_code = "";
   g_secret = "";
   ClearLabels();
  }

//+------------------------------------------------------------------+
void Label(const string id, const string text, const int y, const int size)
  {
   string name = PNL_PREFIX + id;
   if(ObjectFind(0, name) < 0)
     {
      ObjectCreate(0, name, OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, name, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, name, OBJPROP_ANCHOR, ANCHOR_LEFT_UPPER);
      ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
     }
   ObjectSetInteger(0, name, OBJPROP_XDISTANCE, 20);
   ObjectSetInteger(0, name, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, name, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, name, OBJPROP_COLOR, ChartGetInteger(0, CHART_COLOR_FOREGROUND));
   ObjectSetString(0, name, OBJPROP_FONT, "Arial");
   ObjectSetString(0, name, OBJPROP_TEXT, text);
   ChartRedraw(0);
  }

//+------------------------------------------------------------------+
void ClearLabels()
  {
   if(ObjectsDeleteAll(0, PNL_PREFIX) > 0)
      ChartRedraw(0);
  }

//+------------------------------------------------------------------+
//| "K7P2-QX9M": easier to read off the chart and to type.            |
//+------------------------------------------------------------------+
string Pretty(const string code)
  {
   if(StringLen(code) != 8)
      return(code);
   return(StringSubstr(code, 0, 4) + "-" + StringSubstr(code, 4));
  }

//+------------------------------------------------------------------+
void SetTimer(const int seconds)
  {
   if(seconds == g_timer)
      return;
   EventKillTimer();
   if(EventSetTimer(seconds))
      g_timer = seconds;
  }

//+------------------------------------------------------------------+
bool Contains(const ulong &list[], const ulong value)
  {
   for(int i = 0; i < ArraySize(list); i++)
      if(list[i] == value)
         return(true);
   return(false);
  }

//+------------------------------------------------------------------+
string Escape(string text)
  {
   StringReplace(text, "\\", "\\\\");
   StringReplace(text, "\"", "\\\"");
   return(text);
  }
//+------------------------------------------------------------------+
`;

/** The source file the app offers next to a sync key, and the name `npm run ea:build` compiles from. */
export const EA_FILE_NAME = 'LotlingSync.mq5';
/** The compiled EA everyone downloads, served from the website's root (`public/`). */
export const EA_BINARY_NAME = 'LotlingSync.ex5';

export function buildEaSource({
  projectUrl,
  publishableKey,
  syncKey,
}: {
  projectUrl: string;
  publishableKey: string;
  syncKey?: string;
}): string {
  return TEMPLATE.replaceAll('{{PROJECT_URL}}', projectUrl.replace(/\/+$/, ''))
    .replaceAll('{{PUBLISHABLE_KEY}}', publishableKey)
    .replaceAll('{{SYNC_KEY}}', syncKey ?? '')
    .replace(/\n/g, '\r\n'); // MetaEditor is a Windows editor
}
