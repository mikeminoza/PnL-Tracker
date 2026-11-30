/**
 * Source of the MetaTrader 5 Expert Advisor the app hands out. The download
 * fills in this Supabase project's address and publishable key, and the
 * person's sync key when one was just created, so the file works as is.
 *
 * What the EA does, every 30 seconds:
 *   1. Finds positions with a closing deal since its last successful sync
 *      (the first run looks back HistoryDays days).
 *   2. Skips positions that are still open, so partial closes wait.
 *   3. Adds each position up from its deals: volume-weighted entry and exit,
 *      the stop on the opening deal, and profit + commission + swap + fee.
 *   4. Sends them, 200 at a time, to the mt5_ingest database function, which
 *      checks the sync key and skips positions the account already has.
 *
 * It never places, changes or closes trades, and only runs in MT5 for desktop
 * (or on a MetaQuotes VPS): the MT5 phone apps can't run Expert Advisors.
 */
const TEMPLATE = String.raw`//+------------------------------------------------------------------+
//| PnL Tracker Sync                                                  |
//| Sends your closed MetaTrader 5 positions to the PnL Tracker app.  |
//|                                                                   |
//| DESKTOP ONLY: runs in MetaTrader 5 for Windows or Mac, or on a    |
//| MetaQuotes VPS. The MT5 phone apps can't run Expert Advisors.     |
//|                                                                   |
//| It never places, changes or closes trades. It only reads your     |
//| account history and sends closed positions to your journal.       |
//+------------------------------------------------------------------+
#property copyright   "PnL Tracker"
#property version     "1.00"
#property description "Sends closed positions to your PnL Tracker journal. MT5 desktop only. Never trades."

#define PNL_PROJECT_URL "{{PROJECT_URL}}"
#define PNL_API_URL     "{{PROJECT_URL}}/rest/v1/rpc/mt5_ingest"
#define PNL_API_KEY     "{{PUBLISHABLE_KEY}}"
#define PNL_BATCH       200

input string SyncKey           = "{{SYNC_KEY}}"; // Sync key from the app: Account > Connect MetaTrader 5
input int    HistoryDays       = 365;            // How far back to send on the first run
input int    CheckEverySeconds = 30;             // How often to look for newly closed positions

//+------------------------------------------------------------------+
int OnInit()
  {
   if(StringLen(SyncKey) < 20)
     {
      Alert("PnL Tracker: paste your sync key into this EA's inputs. Create one in the app under Account > Connect MetaTrader 5.");
      return(INIT_PARAMETERS_INCORRECT);
     }
   int every = CheckEverySeconds < 10 ? 10 : CheckEverySeconds;
   EventSetTimer(every);
   Print("PnL Tracker: syncing closed positions for account ", AccountInfoInteger(ACCOUNT_LOGIN),
         " every ", every, " seconds. This EA never places trades.");
   Sync();
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   Sync();
  }

//+------------------------------------------------------------------+
//| Finds newly closed positions and sends them.                      |
//+------------------------------------------------------------------+
void Sync()
  {
   long     login = AccountInfoInteger(ACCOUNT_LOGIN);
   string   mark  = "PnLTracker.Synced." + IntegerToString(login);
   datetime now   = TimeCurrent();
   datetime from;
   if(GlobalVariableCheck(mark))
      from = (datetime)(long)GlobalVariableGet(mark) - 3600;   // overlap an hour; the server skips repeats
   else
      from = now - HistoryDays * 86400;

   if(!HistorySelect(from, now + 86400))
     {
      Print("PnL Tracker: couldn't read the account history. Will try again.");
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
   for(int start = 0; start < ArraySize(trades); start += PNL_BATCH)
     {
      int stop = start + PNL_BATCH;
      if(stop > ArraySize(trades))
         stop = ArraySize(trades);
      string batch = "";
      for(int k = start; k < stop; k++)
         batch += (k > start ? "," : "") + trades[k];
      int got = 0;
      if(!Send("[" + batch + "]", got))
         return;   // keep the old mark, so the same positions are tried again next time
      added += got;
     }

   GlobalVariableSet(mark, (double)now);
   if(added > 0)
      Print("PnL Tracker: added ", added, " closed position(s) to your journal.");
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

   json = "{\"external_id\":\"mt5:" + IntegerToString(login) + ":" + IntegerToString((long)position) + "\"" +
          ",\"symbol\":\"" + Escape(symbol) + "\"" +
          ",\"side\":\"" + (openType == DEAL_TYPE_BUY ? "long" : "short") + "\"" +
          ",\"quantity\":" + DoubleToString(inVolume, 3) +
          ",\"entry_price\":" + DoubleToString(inValue / inVolume, digits) +
          ",\"exit_price\":" + DoubleToString(outValue / outVolume, digits) +
          ",\"stop_price\":" + DoubleToString(stopLoss, digits) +
          ",\"fees\":" + DoubleToString(fees, 2) +
          ",\"reported_pnl\":" + DoubleToString(net, 2) +
          ",\"closed_on\":\"" + day + "\"}";
   return(true);
  }

//+------------------------------------------------------------------+
//| Posts one batch. Returns false to retry later.                    |
//+------------------------------------------------------------------+
bool Send(const string tradesJson, int &added)
  {
   added = 0;
   string body = "{\"p_key\":\"" + Escape(SyncKey) + "\",\"p_trades\":" + tradesJson + "}";
   char data[];
   int length = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(data, length - 1);   // drop the closing zero byte
   char   response[];
   string responseHeaders;
   string headers = "Content-Type: application/json\r\napikey: " + PNL_API_KEY + "\r\n";

   ResetLastError();
   int status = WebRequest("POST", PNL_API_URL, headers, 15000, data, response, responseHeaders);
   string text = CharArrayToString(response, 0, WHOLE_ARRAY, CP_UTF8);

   if(status == -1)
     {
      int error = GetLastError();
      if(error == 4014)
         Print("PnL Tracker: MT5 blocked the connection. Open Tools > Options > Expert Advisors, tick ",
               "'Allow WebRequest for listed URL' and add ", PNL_PROJECT_URL);
      else
         Print("PnL Tracker: couldn't reach the server (error ", error, "). Will try again.");
      return(false);
     }
   if(status < 200 || status >= 300)
     {
      Print("PnL Tracker: the server refused the update (HTTP ", status, "): ", text);
      return(false);
     }

   // The reply looks like {"added": 3, "received": 5}.
   int at = StringFind(text, "\"added\":");
   if(at >= 0)
     {
      string rest = StringSubstr(text, at + 8);
      StringTrimLeft(rest);
      added = (int)StringToInteger(rest);
     }
   return(true);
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

export const EA_FILE_NAME = 'PnLTrackerSync.mq5';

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
