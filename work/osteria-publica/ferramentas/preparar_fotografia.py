"""Gera img/fachada.jpg a partir do conceito aprovado: remove os textos e botões desenhados
na captura (a página os refaz em HTML) e o letreiro da placa (a página o redesenha em SVG).
Uso: python3 -I preparar_fotografia.py ../referencias/conceito-aprovado.png ../img/fachada.jpg
Requer opencv-python e numpy."""
import sys
import cv2
import numpy as np

foto = cv2.imread(sys.argv[1])
foto = cv2.resize(foto, (1761, 951), interpolation=cv2.INTER_LANCZOS4)
cinza = cv2.cvtColor(foto, cv2.COLOR_BGR2GRAY)
mascara = np.zeros(cinza.shape, np.uint8)
nucleo = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
claros = cv2.morphologyEx(cinza, cv2.MORPH_TOPHAT, nucleo)
escuros = cv2.morphologyEx(cinza, cv2.MORPH_BLACKHAT, nucleo)

def marcar(origem, limite, x0, y0, x1, y1):
    mascara[y0:y1, x0:x1][origem[y0:y1, x0:x1] > limite] = 255

# textos claros: marca, menu, título, filete e parágrafo
for caixa in [(100, 12, 535, 142), (612, 65, 1262, 122), (1410, 70, 1650, 108),
              (112, 280, 625, 495), (112, 518, 218, 542), (112, 565, 600, 650)]:
    marcar(claros, 22, *caixa)
# letreiro escuro da placa
marcar(escuros, 14, 975, 488, 1390, 772)
mascara = cv2.dilate(mascara, np.ones((7, 7), np.uint8))
# contorno do botão do topo e botão principal inteiro
cv2.rectangle(mascara, (1399, 64), (1664, 116), 255, 9)
cv2.rectangle(mascara, (118, 684), (492, 768), 255, -1)
# cantos arredondados da captura
for x, y in [(0, 0), (1700, 0)]:
    marcar(cinza, 150, x, y, x + 61, y + 55)
mascara = cv2.dilate(mascara, np.ones((3, 3), np.uint8))

limpa = cv2.inpaint(foto, mascara, 9, cv2.INPAINT_TELEA)
suave = cv2.GaussianBlur(limpa, (0, 0), 1.4)
limpa = cv2.addWeighted(limpa, 1.35, suave, -0.35, 0)
cv2.imwrite(sys.argv[2], limpa, [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
