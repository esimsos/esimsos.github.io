# Индекс цен на туристические eSIM

https://esimsos.github.io/ · [English](https://esimsos.github.io/en/)

Открытая витрина данных [eSIM SOS](https://esimsos.net): самые дешёвые пакеты 1, 5 и 10 ГБ по каждой стране, цена за гигабайт, в рублях и долларах. Страница собирается из живого фида https://esimsos.net/feeds/esim-prices.json и обновляется раз в день через GitHub Actions (`.github/workflows/build.yml`).

Методика и данные: https://esimsos.net/data · снимок на GitHub: https://github.com/esimsos/travel-esim-prices · Hugging Face: https://huggingface.co/datasets/esimsos/travel-esim-prices-by-country

## Как пересобрать

```
node scripts/build.js
```

Нужен Node.js 18+, зависимостей нет. Скрипт скачивает фид и перезаписывает `index.html`, `en/index.html`, `sitemap.xml` и `robots.txt`. Если фид недоступен или пустой, файлы не трогаются.

## Лицензия

Данные — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), с указанием источника: **eSIM SOS, https://esimsos.net/data**.
