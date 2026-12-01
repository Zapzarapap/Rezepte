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
      "category": "Kuchen & Kekse",
      "tags": "",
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
| `category` | eine Unterkategorie aus der Liste unten |
| `tags` | mit Komma getrennt, zum Filtern: Basis: Nudeln, Reis, Kartoffeln, Gnocchi, Spätzle & Schupfnudeln, Couscous & Bulgur, Wraps. Protein: Rind, Schwein, Hähnchen, Wurst, Fisch, Lachs, Fleischlos. Außerdem: Suppe. Weitere sind möglich. `Suppe` bei jeder Suppe. `Fleischlos` bei herzhaften Rezepten ohne Fleischstücke und ohne Fisch, Brühe aus Fleisch ist dabei erlaubt. `Lachs` bekommt immer auch `Fisch` |
| `servings` | nur eine Zahl für Portionen (dann umrechenbar), sonst Text wie `2,5 L` |
| `effort` | `1` bis `5` oder leer |
| `hint` | Text hinter "Wichtig:" |
| `ingredients` | eine Zutat pro Zeile, Menge vorne. `### Name` ist eine Zwischenüberschrift |
| `steps` | ein Schritt pro Zeile ohne Nummer. `- ` am Anfang ist ein Unterschritt |
| `updatedAt` | optional, Zeit in Millisekunden. Beim Import gewinnt der neuere Stand |

## Kategorien

Die Oberkategorie ergibt sich aus der Unterkategorie (`GROUPS` in `data.js`).

| Oberkategorie | Unterkategorien |
|---|---|
| Hauptgerichte | Pasta, Reis & Getreide, Kartoffeln & Gnocchi, Fleisch & Fisch, Suppen & Eintöpfe |
| Kleines & Snacks | Brote & Frühstück, Salate, Snacks |
| Beilagen & Soßen | Beilagen, Soßen & Dips |
| Backen & Süßes | Kuchen & Kekse, Teige & Cremes, Desserts |
| Getränke | Getränke |

## TeX zum Drucken

```sh
node tools/json2tex.js Rezeptsammlung.json Rezeptbuch.tex --autor "Name"
pdflatex Rezeptbuch.tex && pdflatex Rezeptbuch.tex
```
