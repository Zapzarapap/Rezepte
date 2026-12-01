# Rezeptformat

Die App ist der führende Stand. Austauschformat ist ihr JSON-Export. Rezepte gehören nicht in dieses öffentliche Repo.

## Neue Rezepte als Datei (z. B. von Claude erstellt)

Eine `.json`-Datei in der App importieren und "Zusammenführen" wählen:

```json
{
  "app": "rezeptbuch",
  "version": 1,
  "recipes": [
    {
      "id": "pfannkuchen",
      "title": "Pfannkuchen",
      "category": "Desserts & Süßes",
      "servings": "4",
      "time": "30 Min.",
      "effort": "1",
      "hint": "",
      "ingredients": "250 g Mehl\n500 ml Milch\n3 Eier\n### Basics\nSalz",
      "steps": "Alles glatt rühren\n- Unterschritt\nPortionsweise ausbacken",
      "notes": ""
    }
  ]
}
```

| Feld | Inhalt |
|---|---|
| `id` | eindeutig, Titel in Kleinbuchstaben mit Bindestrichen, ohne Umlaute. Bei Änderungen beibehalten |
| `category` | Frühstück, Snacks & Fingerfood, Suppen & Eintöpfe, Salate, Pasta, Reisgerichte, Kartoffelgerichte, Fleischgerichte, Fischgerichte, Beilagen, Saucen, Dips & Aufstriche, Desserts & Süßes, Getränke |
| `servings` | nur eine Zahl für Portionen (dann umrechenbar), sonst Text wie `2,5 L` |
| `effort` | `1` bis `5` oder leer |
| `hint` | Text hinter "Wichtig:" |
| `ingredients` | eine Zutat pro Zeile, Menge vorne. `### Name` ist eine Zwischenüberschrift |
| `steps` | ein Schritt pro Zeile ohne Nummer. `- ` am Anfang ist ein Unterschritt |
| `updatedAt` | optional, Zeit in Millisekunden. Beim Import gewinnt der neuere Stand |

## TeX zum Drucken

```sh
node tools/json2tex.js Rezeptsammlung.json Rezeptbuch.tex --autor "Name"
pdflatex Rezeptbuch.tex && pdflatex Rezeptbuch.tex
```
