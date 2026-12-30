from fnmatch import fnmatchcase
from functools import lru_cache

from django.db import models


class TreeKind(models.IntegerChoices):
    """Species with the same colours through the year. The numbers are the positions in
    frontend/src/data/treeKinds.ts, so only add new kinds at the end of both, up to 15."""

    OTHER = 0  # unknown species, or no strong autumn colour
    YELLOW = 1  # yellow in autumn
    BROWN = 2  # brown in autumn
    RED = 3  # red in autumn
    PURPLE = 4  # dark red leaves all summer
    WHITE_BLOSSOM = 5
    PINK_BLOSSOM = 6
    EVERGREEN = 7
    CONIFER = 8  # evergreen, slightly bluer
    BARE_CONIFER = 9  # loses its needles in winter


class TreeForm(models.IntegerChoices):
    """Species with the same shape, leaves and bark. The numbers are the positions in
    frontend/src/data/treeForms.ts, so only add new forms at the end of both, up to 15."""

    ROUND = 0
    BROAD = 1
    FEATHERY = 2  # loose crown with narrow or feathered leaves
    BIRCH = 3
    WEEPING = 4
    COLUMN = 5
    LOW = 6  # small and spreading, such as fruit trees
    CONE = 7
    PINE = 8


# Patterns for lower-case species names; * stands for any text. The first match counts,
# so exceptions within a genus come before the genus itself.
KIND_RULES = [
    (
        TreeKind.PURPLE,
        "fagus*purp* fagus*atropunicea* fagus*riversii* fagus*rohan* acer*schwedleri* acer*faassen* "
        "acer*royal?red* acer*crimson* acer?palmatum*atropurp* betula*purpurea* carpinus*purpurea* "
        "corylus*purpurea* quercus*purpurea* prunus?cerasifera*nigra* prunus?cerasifera*pissardii*",
    ),
    (
        TreeKind.EVERGREEN,
        "arbutus* buxus* choisya* elaeagnus?ebbingei* eriobotrya* ilex* leucothoe* ligustrum* "
        "magnolia?grandiflora* mahonia* nandina* olea* osmanthus* photinia* pinus* podocarpus* "
        "prunus?laurocerasus* prunus?lusitanica* quercus?ilex* quercus?suber* quercus?turneri* "
        "rhododendron* sarcococca* taxus* trachycarpus*",
    ),
    (
        TreeKind.CONIFER,
        "abies* araucaria* calocedrus* cedrus* cephalotaxus* chamaecyparis* cryptomeria* cunninghamia* "
        "cupressocyparis* cupressus* juniperus* picea* platycladus* pseudotsuga* sciadopitys* sequoia* "
        "thuja* thujopsis* torreya* tsuga*",
    ),
    (TreeKind.BARE_CONIFER, "glyptostrobus* larix* metasequoia* pseudolarix* taxodium*"),
    (
        TreeKind.WHITE_BLOSSOM,
        "magnolia?kobus* magnolia?stellata* magnolia?loebneri* prunus*shirotae* prunus*taihaku*",
    ),
    (
        TreeKind.PINK_BLOSSOM,
        "cercis* crataegus*paul*scarlet* magnolia* malus?floribunda* malus*aldenhamensis* malus*eleyi* "
        "malus*lemoinei* malus*liset* malus*mokum* malus*profusion* malus*rudolph* prunus*accolade* "
        "prunus*pandora* prunus*spire* prunus?sargentii* prunus?serrulata* prunus?subhirtella* tamarix*",
    ),
    (
        TreeKind.WHITE_BLOSSOM,
        "amelanchier* cornus?florida* cornus?kousa* crataegus* davidia* halesia* malus* mespilus* "
        "prunus* pyrus*",
    ),
    (
        TreeKind.RED,
        "acer?freemanii* acer?ginnala* acer?palmatum* acer?rubrum* acer?saccharum* cornus* cotinus* "
        "euonymus* fraxinus*raywood* fraxinus*autumn?purple* liquidambar* nyssa* parrotia* "
        "quercus?coccinea* quercus?palustris* quercus?rubra* rhus* sassafras* sorbus?aucuparia* sorbus?commixta* sorbus*dodong*",
    ),
    (TreeKind.BROWN, "aesculus* castanea* fagus* nothofagus* platanus* quercus*"),
    (
        TreeKind.YELLOW,
        "acer* betula* carpinus* carya* catalpa* celtis* cercidiphyllum* cladrastis* corylus* fraxinus* "
        "ginkgo* gleditsia* gymnocladus* juglans* koelreuteria* laburnum* liriodendron* morus* ostrya* "
        "phellodendron* populus* pterocarya* robinia* salix* sorbus* styphnolobium* tilia* ulmus* zelkova*",
    ),
]

FORM_RULES = [
    (TreeForm.BIRCH, "betula*"),
    (TreeForm.PINE, "pinus*"),
    (
        TreeForm.CONE,
        "abies* araucaria* calocedrus* cedrus* chamaecyparis* cryptomeria* cunninghamia* "
        "cupressocyparis* cupressus* glyptostrobus* larix* metasequoia* picea* platycladus* "
        "pseudolarix* pseudotsuga* sciadopitys* sequoia* taxodium* thuja* thujopsis* tsuga*",
    ),
    # Garden forms have their name in quotes, such as "Fagus sylvatica 'Pendula'".
    (TreeForm.WEEPING, "*'*pendula* *'*tristis* *'*chrysocoma* salix?babylonica* salix?sepulcralis*"),
    (
        TreeForm.COLUMN,
        "*'*fastigiat* *'*columnar* *'*amanogawa* *'*erectum* *'*obelisk* *'*dawyck* *'*stricta* "
        "*'*pyramidalis* populus*'*italica* juniperus*",
    ),
    (
        TreeForm.BROAD,
        "aesculus* castanea* catalpa* fagus* juglans* nothofagus* paulownia* platanus* quercus*",
    ),
    (
        TreeForm.FEATHERY,
        "ailanthus* albizia* carya* fraxinus* gleditsia* gymnocladus* koelreuteria* phellodendron* "
        "pterocarya* rhus* robinia* salix* sorbus?aucuparia* styphnolobium*",
    ),
    (
        TreeForm.LOW,
        "amelanchier* cercis* cornus* cotinus* crataegus* elaeagnus* euonymus* halesia* laburnum* "
        "magnolia* malus* mespilus* parrotia* prunus* syringa* tamarix*",
    ),
]


def first_match(species, rules, default):
    name = species.lower()
    for result, patterns in rules:
        if any(fnmatchcase(name, pattern) for pattern in patterns.split()):
            return result
    return default


# Cached: the register has 300,000 trees but fewer than 2,000 species.
@lru_cache(maxsize=None)
def kind_of(species):
    """The TreeKind for a scientific name, such as "Tilia americana"."""
    return first_match(species, KIND_RULES, TreeKind.OTHER)


@lru_cache(maxsize=None)
def form_of(species):
    """The TreeForm for a scientific name, such as "Tilia americana"."""
    return first_match(species, FORM_RULES, TreeForm.ROUND)
