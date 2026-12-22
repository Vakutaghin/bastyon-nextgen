/**
 * Как прокси (pocketnet.gui proxy16/node/rpc.js, Apache-2.0) обращается к ноде:
 * какие методы идут на `/public/`, какие на `/post/`, и к какому типу он
 * приводит каждый параметр, прежде чем отправить его ноде. Нода проверяет
 * типы сама: число там, где ждали строку, она отклонит. Поэтому в прямом
 * подключении параметры приводятся так же, как это делает прокси.
 */

const catalogSpec = {
  getbarteronaccounts: 'obj',
  getbarteronoffersbyaddress: 'str',
  getbarteronoffersbyroottxhashes: 'obj',
  getbarteronfeed: 'obj',
  getbarterondeals: 'obj',
  getbarteronoffersdetails: 'obj',
  getbarteroncomplexdeals: 'obj',
  getbarterongroups: 'obj',
} as const
const catalogMethods = Object.keys(catalogSpec)
export function isCatalogMethod(method: string) {
  return Object.prototype.hasOwnProperty.call(catalogSpec, method)
}

const catalogReads = new Set<string>([
  ...catalogMethods,
  'getuserprofile',
  'getnodeinfo',
  'getfromtotransactions',
])
const accountReads = new Set(['getaddressinfo', 'getuseraddress', 'txunspent', 'getrawtransaction'])

export function publicRead(method: string, parameters: unknown[], scope: 'catalog' | 'standalone') {
  if (!catalogReads.has(method) && !(scope === 'standalone' && accountReads.has(method))) {
    throw new Error(scope === 'catalog' ? 'read_only' : 'unsupported_guest_rpc')
  }
  if (!validRead(method, parameters))
    throw Object.assign(new Error('invalid_rpc_parameters'), {
      stage: 'validation',
      retryable: false,
    })
  return { method, parameters, options: { auth: false } }
}

function validRead(method: string, parameters: unknown[]) {
  if (!Array.isArray(parameters)) return false
  const [arg, flag] = parameters
  const strings = Array.isArray(arg) && arg.every((value) => typeof value === 'string')
  switch (method) {
    case 'getnodeinfo':
      return !parameters.length
    case 'getuserprofile':
      return strings && (parameters.length === 1 || (parameters.length === 2 && flag === '1'))
    case 'getbarteronaccounts':
    case 'getbarteronoffersbyroottxhashes':
      return parameters.length === 1 && strings
    case 'getbarteronoffersbyaddress':
    case 'getaddressinfo':
    case 'getuseraddress':
      return parameters.length === 1 && typeof arg === 'string'
    case 'getrawtransaction':
      return (
        (parameters.length === 1 || (parameters.length === 2 && flag === 1)) &&
        typeof arg === 'string' &&
        /^[a-f0-9]{64}$/i.test(arg)
      )
    case 'txunspent':
      return strings && parameters.length === 3 && parameters.slice(1).every(Number.isSafeInteger)
    case 'getfromtotransactions':
      return (
        parameters.length === 4 &&
        typeof arg === 'string' &&
        typeof flag === 'string' &&
        Number.isSafeInteger(parameters[2]) &&
        typeof parameters[3] === 'string'
      )
    default:
      if (method === 'getbarteronfeed' && parameters.length === 0) return true
      return (
        isCatalogMethod(method) &&
        parameters.length === 1 &&
        !!arg &&
        typeof arg === 'object' &&
        !Array.isArray(arg)
      )
  }
}

/** Методы публичного API ноды (`POST /public/`). */
export const PUBLIC_METHODS = new Set<string>([
  'getcontent',
  'getcontents',
  'getlastcomments',
  'gettags',
  'getrawtransactionwithmessagebyid',
  'getrawtransactionwithmessage',
  'getrawtransaction',
  'getuserprofile',
  'getuserstate',
  'getaccountsetting',
  'getaddressregistration',
  'getusersubscribes',
  'getusersubscribers',
  'getuserblockings',
  'signrawtransactionwithkey',
  'getrecommendedposts',
  'gettime',
  'getmissedinfo',
  'gethotposts',
  'getmostcommentedfeed',
  'getuseraddress',
  'search',
  'searchlinks',
  'searchusers',
  'getcomments',
  'sendcomment',
  'getnodeinfo',
  'getaddressscores',
  'getnotifications',
  'getpostscores',
  'getpagescores',
  'getactivities',
  'getrandomcontents',
  'getrecomendedaccountsbysubscriptions',
  'getrecomendedaccountsbyscoresonsimilaraccounts',
  'getrecomendedaccountsbyscoresfromaddress',
  'getrecomendedcontentsbyscoresfromaddress',
  'getrecomendedaccountsbytags',
  'getboostfeed',
  'getboostsbyaddress',
  'getprofilefeed',
  'getsubscribesfeed',
  'getblocktransactions',
  'getaddressinfo',
  'getaddresstransactions',
  'gettransactions',
  'getblock',
  'getblocks',
  'getlastblocks',
  'getcompactblock',
  'checkstringtype',
  'getstatistic',
  'getinfo',
  'getcoininfo',
  'getpeerinfo',
  'txunspent',
  'estimatefee',
  'estimatesmartfee',
  'gettransaction',
  'gethierarchicalstrip',
  'getprofilecollections',
  'gethistoricalstrip',
  'getusercontents',
  'getcontentstatistic',
  'getuserstatistic',
  'searchbyhash',
  'getstatisticbyhours',
  'getstatisticbydays',
  'getstatisticcontentbyhours',
  'getstatisticcontentbydays',
  'gettopfeed',
  'getrecommendedcontentbyaddress',
  'gettopaccounts',
  'getrecommendedaccountbyaddress',
  'getcontentactions',
  'getsubscribeschannels',
  'getaccountearning',
  ...catalogMethods,
  'getalljury',
  'getjuryassigned',
  'getjurymoderators',
  'getbans',
  'getfromtotransactions',
  'getapps',
  'getappscores',
  'getappcomments',
])

/** Отправка транзакций (`POST /post/`). */
export const POST_METHODS = new Set<string>(['sendrawtransaction', 'sendrawtransactionwithmessage'])

/** Типы параметров по порядку: `str`, `int`, `float`, `bool`, `obj`. */
const PARAM_TYPES: Record<string, string> = {
  createmultisig: '',
  createrawtransaction: 'obj obj',
  decoderawtransaction: '',
  estimatefee: 'int',
  estimatesmartfee: 'int str',
  estimatepriority: 'int',
  generate: 'int',
  getaccountaddress: 'str',
  getaddednodeinfo: '',
  getaddressmempool: 'obj',
  getaddressutxos: 'obj',
  getaddressbalance: 'obj',
  getaddressdeltas: 'obj',
  getaddresstxids: 'obj',
  getbalance: 'str int',
  getstakinginfo: '',
  getbestblockhash: '',
  getblockdeltas: 'str',
  getblock: 'str bool',
  getblockchaininfo: '',
  getblockcount: '',
  getblockhashes: 'int int obj',
  getblockhash: 'int',
  getblockheader: 'str',
  getblocknumber: '',
  getblocktemplate: '',
  getconnectioncount: '',
  getchaintips: '',
  getdifficulty: '',
  getgenerate: '',
  gethashespersec: '',
  getinfo: '',
  getmemorypool: '',
  getmempoolentry: 'str',
  getmempoolinfo: '',
  getmininginfo: '',
  getnetworkinfo: '',
  getpeerinfo: '',
  getrawmempool: 'bool',
  getrawtransaction: 'str int',
  getspentinfo: 'obj',
  gettransaction: '',
  gettxout: 'str int bool',
  gettxoutsetinfo: '',
  getwork: '',
  help: '',
  importprivkey: 'str str bool',
  invalidateblock: 'str',
  keypoolrefill: '',
  listaddressgroupings: '',
  getnewaddress: '',
  listaddresses: '',
  listreceivedbyaccount: 'int bool',
  listreceivedbyaddress: 'int bool',
  listsinceblock: 'str int',
  listtransactions: 'str int int',
  listunspent: 'int int',
  txunspent: 'obj int int',
  listlockunspent: 'bool',
  lockunspent: '',
  move: 'str str float int str',
  prioritisetransaction: 'str float int',
  sendrawtransaction: 'str',
  sendrawtransactionwithmessage: 'str obj str',
  sendtoaddress: 'str float str str',
  setgenerate: 'bool int',
  getreputations: '',
  getrandomcontents: 'str',
  getrecomendedaccountsbytags: 'obj int',
  getcontent: 'obj',
  getcontents: 'str',
  getlastcomments: 'str str str',
  gettags: 'str',
  getrawtransactionwithmessagebyid: 'obj',
  getrawtransactionwithmessage: 'str',
  getuserprofile: 'obj',
  getuserstate: 'str',
  getaddressregistration: 'obj',
  signrawtransactionwithkey: 'str obj',
  getrecommendedposts: 'str',
  gettime: '',
  getmissedinfo: 'str int',
  gethotposts: 'str int int str',
  getmostcommentedfeed: 'int str int str obj obj obj obj obj str int',
  getuseraddress: 'str int',
  search: 'str str str',
  searchlinks: 'obj obj int int',
  searchusers: 'str',
  getcomments: 'str',
  sendcomment: 'str str str str str',
  getnodeinfo: '',
  getaddressscores: 'str',
  getaccountsetting: 'str',
  getactivities: 'str int int obj',
  getpostscores: 'str',
  getpagescores: 'obj str',
  gettopfeed: 'int str int str obj obj obj obj obj str int',
  gettopaccounts: 'int int str obj obj obj obj int',
  getsubscribeschannels: 'str int int int obj',
  getboostfeed: 'int str int str obj obj obj obj obj str str',
  getboostsbyaddress: 'str int str int int',
  getprofilefeed: 'int str int str obj str str str obj str str',
  getsubscribesfeed: 'int str int str obj obj obj obj obj str str',
  getprofilecollections: 'int str int str obj obj obj obj obj str str str str str',
  gethierarchicalstrip: 'int str int str obj obj obj obj obj str str',
  gethistoricalstrip: 'int str int str obj obj obj obj obj str str',
  getusercontents: 'str int str int obj str',
  getcontentsstatistic: 'obj str int int',
  getblocktransactions: 'str int int',
  getaddressinfo: 'str',
  getcoininfo: 'int',
  getaddresstransactions: 'str int int int',
  gettransactions: 'obj',
  getblocks: 'int int int',
  getlastblocks: 'int int',
  checkstringtype: 'str',
  getstatistic: 'int int',
  getuserstatistic: 'str int int int int',
  getusersubscribes: 'str str str str int',
  getusersubscribers: 'str str str str int',
  getuserblockings: 'str int str str str int',
  getrecomendedaccountsbysubscriptions: 'str',
  getrecomendedaccountsbyscoresonsimilaraccounts: 'str',
  getrecomendedaccountsbyscoresfromaddress: 'str',
  getrecommendedcontentbyaddress: 'str str obj str int',
  getrecomendedcontentsbyscoresfromaddress: 'str obj int int int',
  getrecommendedaccountbyaddress: 'str str obj str int',
  getcontentactions: 'str',
  getnotifications: 'int',
  getcompactblock: 'str int',
  searchbyhash: 'str',
  getstatisticbyhours: 'int int',
  getstatisticbydays: 'int int',
  getstatisticcontentbyhours: 'int int',
  getstatisticcontentbydays: 'int int',
  stop: '',
  dumpwallet: 'str',
  importwallet: 'str',
  getaccountearning: 'str int int',
  ...catalogSpec,
  getalljury: '',
  getjuryassigned: 'str',
  getjurymoderators: 'str',
  getbans: 'str',
  getapps: 'obj str int int int str bool',
  getappscores: 'str int int int str bool',
  getappcomments: 'str int int int str bool',
  getfromtotransactions: 'str str int',
}

type Coerce = (arg: unknown) => unknown

// Нестрогие сравнения и `||` — как у прокси: 0, '' и false становятся
// значениями по умолчанию, '1' и 'true' — истиной.
const COERCE: Record<string, Coerce> = {
  str: (arg) => String(arg || ''),
  int: (arg) => parseFloat(String(arg || '0')),
  float: (arg) => parseFloat(String(arg || '0')),
  bool: (arg) =>
    arg === true || arg === 1 || arg === '1' || String(arg ?? '').toLowerCase() === 'true',
  obj: (arg) => {
    if (typeof arg !== 'string') return arg || ''
    try {
      return JSON.parse(arg) as unknown
    } catch {
      return ''
    }
  },
}

/**
 * Параметры метода, приведённые к типам, которых ждёт нода. Не массив
 * (`getapps` шлёт объект) прокси оборачивает в `[объект]` — так же и здесь.
 */
export function coerceParams(method: string, params: unknown): unknown[] {
  const list: unknown[] = params == null ? [] : Array.isArray(params) ? params : [params]
  const spec = PARAM_TYPES[method]
  if (spec === undefined) return [...list]
  const types = spec.split(' ')
  return list.map((arg, i) => {
    const type = types[i]
    if (type === undefined) return arg
    return (COERCE[type] ?? COERCE.str!)(arg)
  })
}

/** Куда отправлять метод: транзакции — на `/post/`, остальное — на `/public/`. */
export function nodePath(method: string): '/post/' | '/public/' {
  return POST_METHODS.has(method) ? '/post/' : '/public/'
}
