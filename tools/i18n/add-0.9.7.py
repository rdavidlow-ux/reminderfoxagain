#!/usr/bin/env python3
# Adds the strings of 0.9.7 (the question before something typed is lost) to catalog.txt and every <code>.txt (run
# once); then run: node tools/i18n/build.js
import os
DIR = os.path.dirname(os.path.abspath(__file__))
EN = ["Save your changes?", "What you entered here isn't saved yet.", "Keep editing", "Don't save"]
L = {
 'ar': ["هل تريد حفظ تغييراتك؟", "ما أدخلته هنا لم يُحفظ بعد.", "متابعة التحرير", "عدم الحفظ"],
 'be-BY': ["Захаваць змены?", "Уведзенае тут яшчэ не захавана.", "Працягнуць рэдагаванне", "Не захоўваць"],
 'ca-AD': ["Voleu desar els canvis?", "El que heu introduït aquí encara no s'ha desat.", "Continua editant", "No desis"],
 'cs-CZ': ["Uložit změny?", "To, co jste zde zadali, ještě není uložené.", "Pokračovat v úpravách", "Neukládat"],
 'da': ["Vil du gemme dine ændringer?", "Det, du har indtastet her, er ikke gemt endnu.", "Fortsæt redigering", "Gem ikke"],
 'de': ["Änderungen speichern?", "Was Sie hier eingegeben haben, ist noch nicht gespeichert.", "Weiter bearbeiten", "Nicht speichern"],
 'es-ES': ["¿Guardar los cambios?", "Lo que ha introducido aquí aún no se ha guardado.", "Seguir editando", "No guardar"],
 'et-EE': ["Kas salvestada muudatused?", "Siia sisestatu pole veel salvestatud.", "Jätka muutmist", "Ära salvesta"],
 'fi': ["Tallennetaanko muutokset?", "Tähän kirjoittamaasi ei ole vielä tallennettu.", "Jatka muokkausta", "Älä tallenna"],
 'fr': ["Enregistrer vos modifications ?", "Ce que vous avez saisi ici n'est pas encore enregistré.", "Continuer la modification", "Ne pas enregistrer"],
 'fy-NL': ["Jo wizigingen bewarje?", "Wat jo hjir ynfierd hawwe, is noch net bewarre.", "Fierder bewurkje", "Net bewarje"],
 'ga-IE': ["Sábháil do chuid athruithe?", "Níl an méid a chuir tú isteach anseo sábháilte fós.", "Lean den eagarthóireacht", "Ná sábháil"],
 'gl-ES': ["Gardar os cambios?", "O que introduciu aquí aínda non se gardou.", "Seguir editando", "Non gardar"],
 'he-IL': ["לשמור את השינויים?", "מה שהוזן כאן עדיין לא נשמר.", "המשך עריכה", "ללא שמירה"],
 'hu-HU': ["Menti a módosításokat?", "Amit itt megadott, még nincs mentve.", "Szerkesztés folytatása", "Ne mentse"],
 'it': ["Salvare le modifiche?", "Ciò che hai inserito qui non è ancora salvato.", "Continua a modificare", "Non salvare"],
 'ja-JP': ["変更を保存しますか？", "ここに入力した内容はまだ保存されていません。", "編集を続ける", "保存しない"],
 'ko-KR': ["변경 내용을 저장할까요?", "여기에 입력한 내용이 아직 저장되지 않았습니다.", "계속 편집", "저장 안 함"],
 'mn-MN': ["Өөрчлөлтүүдийг хадгалах уу?", "Энд оруулсан зүйл тань хараахан хадгалагдаагүй байна.", "Үргэлжлүүлэн засах", "Хадгалахгүй"],
 'nb-NO': ["Vil du lagre endringene?", "Det du har skrevet inn her, er ikke lagret ennå.", "Fortsett å redigere", "Ikke lagre"],
 'nl': ["Wijzigingen opslaan?", "Wat u hier hebt ingevoerd, is nog niet opgeslagen.", "Verder bewerken", "Niet opslaan"],
 'pl': ["Zapisać zmiany?", "To, co tu wpisano, nie jest jeszcze zapisane.", "Edytuj dalej", "Nie zapisuj"],
 'pt-BR': ["Salvar as alterações?", "O que você inseriu aqui ainda não foi salvo.", "Continuar editando", "Não salvar"],
 'pt-PT': ["Guardar as alterações?", "O que introduziu aqui ainda não foi guardado.", "Continuar a editar", "Não guardar"],
 'ro-RO': ["Salvați modificările?", "Ce ați introdus aici nu este încă salvat.", "Continuă editarea", "Nu salva"],
 'ru-RU': ["Сохранить изменения?", "Введённое здесь ещё не сохранено.", "Продолжить редактирование", "Не сохранять"],
 'sk-SK': ["Uložiť zmeny?", "To, čo ste sem zadali, ešte nie je uložené.", "Pokračovať v úpravách", "Neukladať"],
 'sv-SE': ["Spara dina ändringar?", "Det du har skrivit in här är inte sparat än.", "Fortsätt redigera", "Spara inte"],
 'tr': ["Değişiklikler kaydedilsin mi?", "Buraya girdikleriniz henüz kaydedilmedi.", "Düzenlemeye devam et", "Kaydetme"],
 'uk-UA': ["Зберегти зміни?", "Введене тут ще не збережено.", "Продовжити редагування", "Не зберігати"],
 'vi': ["Lưu các thay đổi?", "Nội dung bạn nhập ở đây chưa được lưu.", "Tiếp tục sửa", "Không lưu"],
 'zh-CN': ["要保存更改吗？", "你在此输入的内容尚未保存。", "继续编辑", "不保存"],
 'zh-TW': ["要儲存更改嗎？", "你在此輸入的內容尚未儲存。", "繼續編輯", "不儲存"],
}


def main():
    cat = os.path.join(DIR, 'catalog.txt')
    text = open(cat, encoding='utf8').read()
    lines = [l for l in text.split('\n') if l.strip() and not l.startswith('#')]
    if EN[0] in lines:
        print('already added')
        return
    for s in EN:
        assert s not in lines, s
    start = len(lines) + 1
    have = sorted(f[:-4] for f in os.listdir(DIR) if f.endswith('.txt') and f != 'catalog.txt')
    assert sorted(L) == have, set(L) ^ set(have)
    for code, tr in L.items():
        assert len(tr) == len(EN) and all(t.strip() for t in tr), (code, len(tr))
    if not text.endswith('\n'):
        text += '\n'
    text += "# 0.9.7: the question before something typed is lost\n" + ''.join(s + '\n' for s in EN)
    open(cat, 'w', encoding='utf8').write(text)
    for code, tr in L.items():
        p = os.path.join(DIR, f'{code}.txt')
        txt = open(p, encoding='utf8').read()
        if not txt.endswith('\n'):
            txt += '\n'
        txt += ''.join(f'{start + i}| {t}\n' for i, t in enumerate(tr))
        open(p, 'w', encoding='utf8').write(txt)
    print('added', len(EN), 'from', start, 'in', len(L), 'languages')


main()
