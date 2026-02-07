


本專案主要使用controller, service, repository三層架構來組織程式碼。以下是每一層的說明


- controller:即webapi入口、排程、主要決定怎麼call service的方法，這個專案排程api都寫在index.js
- service:主要跑邏輯，僅在./Services下
- repository:主要處理外部IO：如HostClient、Repos等
- Handles，比較特別，主要為將常用的repository組織邏輯化
service不會呼叫service，repository不會呼叫repository，service只能呼叫repository或Handles
有共用的邏輯會寫在Handles裡面，service只能呼叫Handles來達成目的，減少service的複雜度


Funcs比較特別、這是用於ai


環境變數使用.env若是有缺直接報錯減少複雜度




寫的程式碼、註解、文件、UI皆使用英文

字串使用"而不是'

理論上不需要註解、類別名稱、方法名稱、參數名稱就應該可以表示意圖

