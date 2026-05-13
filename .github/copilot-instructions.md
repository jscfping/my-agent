


本專案主要使用controller, service, repository三層架構來組織程式碼。以下是每一層的說明
- controller:即webapi入口、排程、主要決定怎麼call service的方法，這個專案排程api都寫在index.js
- service:主要跑邏輯，僅在./Services下
- repository:主要處理外部IO：如HostClient、Repos等
- handles，比較特別，主要為將常用的repository組織邏輯化
service不會呼叫service，repository不會呼叫repository，service只能呼叫repository或handles
有共用的邏輯會寫在handles裡面，service只能呼叫handles來達成目的，減少service的複雜度



環境變數使用.env若是有缺直接報錯減少複雜度



使用清楚的類別、變數、方法命名取代註解，讓程式碼本身就能表達意圖
寫的程式碼、註解、文件、UI皆使用英文

字串使用雙引號而非單引號
要分號

Promise的相關非同步方法使用Async命名結尾
一個類別一個檔案


